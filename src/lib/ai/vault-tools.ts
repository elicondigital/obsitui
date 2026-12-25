/**
 * The tools the vault agent can use. Reading tools see proposed changes as if
 * they were already made; editing tools only stage changes, never write.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { scanVault, flattenNotes, loadNote, parseNote, resolveLink, type VaultNote } from "../vault.js";
import { rankNotes } from "../search.js";
import { planLinkUpdates } from "../links.js";
import { diffStat } from "../diff.js";
import { currentText, safeNotePath, stageDelete, stageMove, stageWrite, type Change } from "./changeset.js";

export interface ToolContext {
  vaultPath: string;
  changes: Change[];
  /** Optional meaning-based search, best match first */
  semanticSearch?: (query: string) => Promise<VaultNote[]>;
  /** Vault contents as of the start of the turn */
  disk: VaultNote[];
}

export interface ToolResult {
  /** What the model sees */
  text: string;
  isError: boolean;
  /** One line for the user */
  activity: string;
}

export interface ToolDefinition {
  name: string;
  description: string;
  input_schema: {
    type: "object";
    properties: Record<string, { type: string; description?: string; enum?: string[] }>;
    required?: string[];
  };
}

const MAX_CHARS = 60_000;
const NOTE = { type: "string", description: "Note name or vault-relative path" };
const FOLDER = { type: "string", description: "Only notes in this folder, e.g. Projects/Work" };
const TAG = { type: "string", description: "Only notes with this tag, without #" };

export const VAULT_TOOLS: ToolDefinition[] = [
  {
    name: "search_notes",
    description: "Search note names, tags and contents. Returns the best matches with the matching lines. Try different wording if the first search misses.",
    input_schema: {
      type: "object",
      properties: { query: { type: "string" }, folder: FOLDER, tag: TAG, limit: { type: "integer", description: "Default 10" } },
      required: ["query"],
    },
  },
  {
    name: "list_notes",
    description: "List notes with their modified dates, most recent first unless sorted by name. Use this for time-based requests or to see how a folder is organised.",
    input_schema: {
      type: "object",
      properties: {
        folder: FOLDER,
        tag: TAG,
        name_contains: { type: "string" },
        modified_after: { type: "string", description: "YYYY-MM-DD" },
        sort: { type: "string", enum: ["modified", "name"] },
        limit: { type: "integer", description: "Default 50" },
      },
    },
  },
  {
    name: "read_note",
    description: "Read a note's raw markdown, including frontmatter. Long notes come in parts; the result says how to get the next one.",
    input_schema: {
      type: "object",
      properties: {
        note: NOTE,
        offset: { type: "integer", description: "First line, from 1" },
        limit: { type: "integer", description: "Number of lines, default 1000" },
      },
      required: ["note"],
    },
  },
  {
    name: "note_links",
    description: "List the notes a note links to, and the notes that link to it with the linking line.",
    input_schema: { type: "object", properties: { note: NOTE }, required: ["note"] },
  },
  {
    name: "list_tags",
    description: "List every tag in the vault with how many notes use it.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "edit_note",
    description: "Propose replacing one passage in a note. old_text must match the raw note exactly and occur once; include surrounding lines if needed. Read the note first.",
    input_schema: {
      type: "object",
      properties: { note: NOTE, old_text: { type: "string" }, new_text: { type: "string" } },
      required: ["note", "old_text", "new_text"],
    },
  },
  {
    name: "create_note",
    description: "Propose a new note. Missing folders are created.",
    input_schema: {
      type: "object",
      properties: { path: { type: "string", description: "Vault-relative path" }, content: { type: "string", description: "Full markdown, with any frontmatter" } },
      required: ["path", "content"],
    },
  },
  {
    name: "move_note",
    description: "Propose renaming or moving a note. Every [[link]] to it is updated for you.",
    input_schema: {
      type: "object",
      properties: { note: NOTE, new_path: { type: "string", description: "New vault-relative path" } },
      required: ["note", "new_path"],
    },
  },
  {
    name: "delete_note",
    description: "Propose moving a note to the vault's .trash folder.",
    input_schema: { type: "object", properties: { note: NOTE }, required: ["note"] },
  },
];

export function createToolContext(
  vaultPath: string,
  changes: Change[],
  semanticSearch?: ToolContext["semanticSearch"],
): ToolContext {
  return { vaultPath, changes, semanticSearch, disk: flattenNotes(scanVault(vaultPath)).map(loadNote) };
}

// ─── Helpers ───

/** The vault with proposed changes overlaid. */
function visibleNotes(ctx: ToolContext): VaultNote[] {
  if (ctx.changes.length === 0) return ctx.disk;
  const replaced = new Set(ctx.changes.flatMap((c) => (c.from ? [c.path, c.from] : [c.path])));
  const proposed = ctx.changes
    .filter((c) => c.after !== null)
    .map((c) =>
      parseNote(
        { path: path.join(ctx.vaultPath, c.path), relativePath: c.path, name: path.parse(c.path).name },
        c.after!,
      ),
    );
  return [...ctx.disk.filter((n) => !replaced.has(n.relativePath)), ...proposed];
}

function findNote(ctx: ToolContext, ref: string): VaultNote {
  const note = resolveLink(visibleNotes(ctx), ref.trim().replace(/^\[\[|\]\]$/g, ""));
  if (!note) throw new Error(`No such note: ${ref}`);
  // A bare name must not silently pick one of several notes
  if (!ref.includes("/")) {
    const same = visibleNotes(ctx).filter((n) => n.name.toLowerCase() === note.name.toLowerCase());
    if (same.length > 1) {
      throw new Error(`Several notes are called "${ref}"; use a path: ${same.map((n) => n.relativePath).join(", ")}`);
    }
  }
  return note;
}

function rawText(ctx: ToolContext, note: VaultNote): string {
  safeNotePath(ctx.vaultPath, note.relativePath);
  const text = currentText(ctx.changes, ctx.vaultPath, note.relativePath);
  if (text === null) throw new Error(`No such note: ${note.relativePath}`);
  return text;
}

function filterNotes(ctx: ToolContext, folder?: string, tag?: string): VaultNote[] {
  const prefix = folder?.replace(/^\.?\/+|\/+$/g, "").toLowerCase();
  const wanted = tag?.replace(/^#/, "").toLowerCase();
  return visibleNotes(ctx).filter((n) => {
    if (prefix && prefix !== "." && !n.relativePath.toLowerCase().startsWith(`${prefix}/`)) return false;
    return !wanted || (n.tags ?? []).some((t) => t.toLowerCase() === wanted || t.toLowerCase().startsWith(`${wanted}/`));
  });
}

function modified(note: VaultNote): Date {
  return fs.statSync(note.path, { throwIfNoEntry: false })?.mtime ?? new Date();
}

const localDay = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const count = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? "" : "s"}`;

function clip(text: string): string {
  return text.length <= MAX_CHARS ? text : `${text.slice(0, MAX_CHARS)}\n[Cut off here: narrow the request to see the rest]`;
}

/** Check input against the tool's schema; the API does not guarantee a match. */
function validate(tool: ToolDefinition, input: unknown): Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) throw new Error("Input must be an object");
  const values = input as Record<string, unknown>;
  for (const key of tool.input_schema.required ?? []) {
    if (values[key] === undefined) throw new Error(`Missing input: ${key}`);
  }
  for (const [key, spec] of Object.entries(tool.input_schema.properties)) {
    const value = values[key];
    if (value === undefined) continue;
    const valid = spec.type === "integer" ? Number.isInteger(value) && (value as number) > 0 : typeof value === spec.type;
    if (!valid) throw new Error(`Input ${key} must be a ${spec.type === "integer" ? "positive integer" : spec.type}`);
  }
  return values;
}

// ─── Execution ───

type Outcome = { text: string; activity: string };

export async function executeTool(ctx: ToolContext, name: string, input: unknown): Promise<ToolResult> {
  const tool = VAULT_TOOLS.find((t) => t.name === name);
  if (!tool) return { text: `Unknown tool: ${name}`, isError: true, activity: `Unknown tool ${name}` };
  try {
    return { ...(await run(ctx, name, validate(tool, input))), isError: false };
  } catch (err) {
    const message = (err as Error).message;
    return { text: message, isError: true, activity: `${name.replace("_", " ")}: ${message}` };
  }
}

async function run(ctx: ToolContext, name: string, input: Record<string, unknown>): Promise<Outcome> {
  const str = (key: string) => input[key] as string;
  const optional = (key: string) => input[key] as string | undefined;
  const num = (key: string, fallback: number) => (input[key] as number | undefined) ?? fallback;

  switch (name) {
    case "search_notes": {
      const query = str("query");
      const limit = num("limit", 10);
      const candidates = filterNotes(ctx, optional("folder"), optional("tag"));
      const ranked = rankNotes(candidates, query, limit);
      const allowed = new Map(candidates.map((n) => [n.relativePath, n]));
      const seen = new Set(ranked.map((r) => r.note.relativePath));
      let related: VaultNote[] = [];
      let warning = "";
      if (ctx.semanticSearch) {
        try {
          related = (await ctx.semanticSearch(query))
            .flatMap((n) => allowed.get(n.relativePath) ?? [])
            .filter((n) => !seen.has(n.relativePath))
            .slice(0, 5);
        } catch (err) {
          warning = ` (semantic search failed: ${(err as Error).message})`;
        }
      }
      const parts = ranked.map((r) =>
        [r.note.relativePath, ...r.snippets.map((s) => `  ${s.line}: ${s.text}`)].join("\n"),
      );
      if (related.length) parts.push(`Related by meaning:\n${related.map((n) => `  ${n.relativePath}`).join("\n")}`);
      return {
        text: clip(parts.join("\n") || "No matches."),
        activity: `Searched "${query}" · ${count(ranked.length + related.length, "note")}${warning}`,
      };
    }

    case "list_notes": {
      const after = optional("modified_after");
      if (after && !/^\d{4}-\d{2}-\d{2}$/.test(after)) throw new Error("modified_after must be YYYY-MM-DD");
      const contains = optional("name_contains")?.toLowerCase();
      const all = filterNotes(ctx, optional("folder"), optional("tag"))
        .filter((n) => !contains || n.name.toLowerCase().includes(contains))
        .map((note) => ({ note, time: modified(note) }))
        .filter(({ time }) => !after || localDay(time) >= after)
        .sort((a, b) =>
          input.sort === "name"
            ? a.note.relativePath.localeCompare(b.note.relativePath)
            : b.time.getTime() - a.time.getTime(),
        );
      const shown = all.slice(0, num("limit", 50));
      const lines = shown.map(({ note, time }) => `${localDay(time)}  ${note.relativePath}`);
      if (shown.length < all.length) lines.push(`[${all.length - shown.length} more; raise limit or filter]`);
      return { text: clip(lines.join("\n") || "No notes match."), activity: `Listed ${count(all.length, "note")}` };
    }

    case "read_note": {
      const note = findNote(ctx, str("note"));
      const lines = rawText(ctx, note).split("\n");
      const from = num("offset", 1);
      if (from > lines.length) throw new Error(`${note.relativePath} has only ${lines.length} lines`);
      const wanted = lines.slice(from - 1, from - 1 + num("limit", 1000));
      let size = 0;
      let fit = 0;
      while (fit < wanted.length && (fit === 0 || size + wanted[fit]!.length < MAX_CHARS)) size += wanted[fit++]!.length + 1;
      const end = from - 1 + fit;
      const more = end < lines.length ? `\n[Lines ${from}-${end} of ${lines.length}. Continue with offset ${end + 1}]` : "";
      return {
        text: `${note.relativePath}\n\n${clip(wanted.slice(0, fit).join("\n"))}${more}`,
        activity: `Read ${note.relativePath}`,
      };
    }

    case "note_links": {
      const note = findNote(ctx, str("note"));
      const notes = visibleNotes(ctx);
      const current = notes.find((n) => n.relativePath === note.relativePath) ?? note;
      const outgoing = [...new Set(current.links ?? [])].map(
        (l) => `  [[${l}]] → ${resolveLink(notes, l)?.relativePath ?? "no such note"}`,
      );
      const incoming = notes.flatMap((n) => {
        if (n.relativePath === note.relativePath) return [];
        const link = (n.links ?? []).find((l) => resolveLink(notes, l)?.relativePath === note.relativePath);
        if (link === undefined) return [];
        const line = (n.content ?? "").split("\n").find((l) => l.includes(`[[${link}`)) ?? "";
        return [`  ${n.relativePath}: ${line.trim().slice(0, 200)}`];
      });
      return {
        text: clip(`Links to:\n${outgoing.join("\n") || "  none"}\nLinked from:\n${incoming.join("\n") || "  none"}`),
        activity: `Followed links of ${note.name} · ${outgoing.length} out, ${incoming.length} in`,
      };
    }

    case "list_tags": {
      const tags = new Map<string, number>();
      for (const n of visibleNotes(ctx)) for (const t of new Set(n.tags)) tags.set(t, (tags.get(t) ?? 0) + 1);
      const lines = [...tags].sort((a, b) => b[1] - a[1]).map(([tag, n]) => `${tag} (${n})`);
      return { text: clip(lines.join("\n") || "No tags."), activity: `Listed ${count(tags.size, "tag")}` };
    }

    case "edit_note": {
      const note = findNote(ctx, str("note"));
      const text = rawText(ctx, note);
      const oldText = str("old_text");
      if (!oldText) throw new Error("old_text is empty");
      const at = text.indexOf(oldText);
      if (at === -1) throw new Error(`old_text was not found in ${note.relativePath}; read it again and copy the text exactly`);
      if (text.indexOf(oldText, at + 1) !== -1) throw new Error("old_text occurs more than once; include more surrounding text");
      const next = text.slice(0, at) + str("new_text") + text.slice(at + oldText.length);
      ctx.changes = stageWrite(ctx.changes, ctx.vaultPath, note.relativePath, next);
      const { added, removed } = diffStat(text, next);
      return { text: "Proposed. The user will review it.", activity: `Proposed edit to ${note.relativePath} (+${added} −${removed})` };
    }

    case "create_note": {
      const rel = safeNotePath(ctx.vaultPath, str("path"));
      if (currentText(ctx.changes, ctx.vaultPath, rel) !== null) throw new Error(`${rel} already exists; use edit_note`);
      ctx.changes = stageWrite(ctx.changes, ctx.vaultPath, rel, str("content"));
      return { text: `Proposed new note ${rel}. The user will review it.`, activity: `Proposed new note ${rel}` };
    }

    case "move_note": {
      const from = findNote(ctx, str("note")).relativePath;
      const to = safeNotePath(ctx.vaultPath, str("new_path"));
      if (from === to) throw new Error("The note is already there");
      const edits = planLinkUpdates(visibleNotes(ctx), from, to, (n) => currentText(ctx.changes, ctx.vaultPath, n.relativePath));
      let changes = stageMove(ctx.changes, ctx.vaultPath, from, to);
      for (const edit of edits) {
        changes = stageWrite(changes, ctx.vaultPath, edit.relativePath === from ? to : edit.relativePath, edit.after);
      }
      ctx.changes = changes;
      const others = edits.filter((e) => e.relativePath !== from).length;
      return {
        text: `Proposed move to ${to}, updating links in ${count(others, "other note")}. The user will review it.`,
        activity: `Proposed move ${from} → ${to} · links in ${count(others, "note")}`,
      };
    }

    case "delete_note": {
      const rel = findNote(ctx, str("note")).relativePath;
      ctx.changes = stageDelete(ctx.changes, ctx.vaultPath, rel);
      return { text: `Proposed moving ${rel} to .trash. The user will review it.`, activity: `Proposed deleting ${rel}` };
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}
