/**
 * Proposed vault changes.
 *
 * The agent only ever edits a list of `Change`s held in memory. Nothing
 * reaches disk until the user approves it and `applyChanges` runs.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { deleteNote } from "../fileops.js";

export interface Change {
  /** Vault-relative path of the note (after the move, if it moves) */
  path: string;
  /** Original path, when the note is being moved */
  from?: string;
  /** Text on disk when first proposed; null for a new note */
  before: string | null;
  /** Proposed text; null to delete the note */
  after: string | null;
}

interface AppliedChange extends Change {
  /** Where a deleted note went */
  trashPath?: string;
}

const UNDO_FILE = path.join(".obsitui-index", "agent-undo.json");
const MAX_UNDO = 20;

// ─── Paths ───

/**
 * Turn a model-supplied path into a safe vault-relative note path, or throw.
 * Hidden folders (.obsidian, .trash, .git) and symlinks out are off limits.
 */
export function safeNotePath(vaultPath: string, input: string): string {
  const cleaned = input.trim().replace(/\\/g, "/");
  if (!cleaned) throw new Error("Path is empty");
  if (path.isAbsolute(cleaned)) throw new Error(`Path is outside the vault: ${input}`);
  const rel = path.posix.normalize(/\.(md|markdown)$/i.test(cleaned) ? cleaned : `${cleaned}.md`);
  if (rel.split("/").some((part) => part.startsWith(".") || part === "node_modules")) {
    throw new Error(`Path is outside the vault or in a hidden folder: ${input}`);
  }

  // Resolve symlinks on the deepest part that exists
  let existing = path.join(vaultPath, rel);
  while (!fs.existsSync(existing) && !isSymlink(existing)) existing = path.dirname(existing);
  const root = fs.realpathSync(vaultPath);
  let real: string;
  try {
    real = fs.realpathSync(existing);
  } catch {
    throw new Error(`Path is a broken link: ${input}`);
  }
  if (real !== root && !real.startsWith(root + path.sep)) {
    throw new Error(`Path is outside the vault: ${input}`);
  }
  return rel;
}

function isSymlink(p: string): boolean {
  return fs.lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink() ?? false;
}

function diskText(vaultPath: string, rel: string): string | null {
  const abs = path.join(vaultPath, rel);
  return fs.existsSync(abs) ? fs.readFileSync(abs, "utf-8") : null;
}

// ─── Staging (pure: returns a new list) ───

/** A note's text as the agent should see it: proposals first, then disk. */
export function currentText(changes: Change[], vaultPath: string, rel: string): string | null {
  const change = changes.find((c) => c.path === rel);
  if (change) return change.after;
  if (changes.some((c) => c.from === rel)) return null;
  return diskText(vaultPath, rel);
}

const isNoop = (c: Change): boolean => !c.from && c.before === c.after;

function put(changes: Change[], next: Change): Change[] {
  const rest = changes.filter((c) => c.path !== next.path);
  return isNoop(next) ? rest : [...rest, next];
}

export function stageWrite(changes: Change[], vaultPath: string, rel: string, text: string): Change[] {
  const existing = changes.find((c) => c.path === rel);
  if (!existing && changes.some((c) => c.from === rel)) {
    throw new Error(`${rel} is being moved; choose another path`);
  }
  return put(changes, existing ? { ...existing, after: text } : { path: rel, before: diskText(vaultPath, rel), after: text });
}

export function stageMove(changes: Change[], vaultPath: string, from: string, to: string): Change[] {
  const text = currentText(changes, vaultPath, from);
  if (text === null) throw new Error(`No such note: ${from}`);
  const existing = changes.find((c) => c.path === from);
  const origin = existing ? existing.from ?? (existing.before === null ? undefined : from) : from;
  if (to !== origin && (diskText(vaultPath, to) !== null || changes.some((c) => c.path === to || c.from === to))) {
    throw new Error(`A note already exists at ${to}`);
  }
  const moved: Change = {
    path: to,
    before: existing ? existing.before : text,
    after: text,
  };
  if (origin && origin !== to) moved.from = origin;
  return put(changes.filter((c) => c.path !== from), moved);
}

export function stageDelete(changes: Change[], vaultPath: string, rel: string): Change[] {
  const text = currentText(changes, vaultPath, rel);
  if (text === null) throw new Error(`No such note: ${rel}`);
  const existing = changes.find((c) => c.path === rel);
  return put(changes.filter((c) => c.path !== rel), {
    path: existing?.from ?? rel,
    before: existing ? existing.before : text,
    after: null,
  });
}

// ─── Applying ───

export type ApplyResult =
  | { ok: true }
  /** `applied` lists changes that were made before an error stopped the rest */
  | { ok: false; conflicts: string[]; applied: string[]; error?: string };

/**
 * Write approved changes to the vault. If any note no longer matches what the
 * change was based on, nothing is written and the conflicts are returned.
 */
export function applyChanges(vaultPath: string, changes: Change[]): ApplyResult {
  const conflicts = changes
    .filter((c) => {
      if (diskText(vaultPath, c.from ?? c.path) !== c.before) return true;
      return c.from !== undefined && !sameFile(vaultPath, c.from, c.path) && diskText(vaultPath, c.path) !== null;
    })
    .map((c) => c.path);
  if (conflicts.length > 0) return { ok: false, conflicts, applied: [] };

  const applied: AppliedChange[] = [];
  try {
    for (const change of changes) {
      safeNotePath(vaultPath, change.path); // the folder may have changed since staging
      const abs = path.join(vaultPath, change.path);
      if (change.after === null) {
        const trashed = deleteNote(vaultPath, abs);
        applied.push({ ...change, trashPath: path.relative(vaultPath, trashed) });
        continue;
      }
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      if (change.from) fs.renameSync(path.join(vaultPath, change.from), abs);
      if (change.after !== change.before) {
        try {
          fs.writeFileSync(abs, change.after, "utf-8");
        } catch (err) {
          if (change.from) fs.renameSync(abs, path.join(vaultPath, change.from));
          throw err;
        }
      }
      applied.push(change);
    }
  } catch (err) {
    return { ok: false, conflicts: [], applied: applied.map((c) => c.path), error: (err as Error).message };
  } finally {
    if (applied.length > 0) saveUndo(vaultPath, [...loadUndo(vaultPath), applied].slice(-MAX_UNDO));
  }
  return { ok: true };
}

/** True for a case-only rename on a case-insensitive filesystem. */
function sameFile(vaultPath: string, a: string, b: string): boolean {
  const stat = (rel: string) => fs.statSync(path.join(vaultPath, rel), { throwIfNoEntry: false });
  const [x, y] = [stat(a), stat(b)];
  return !!x && !!y && x.ino === y.ino && x.dev === y.dev;
}

// ─── Undo ───

function loadUndo(vaultPath: string): AppliedChange[][] {
  try {
    const data: unknown = JSON.parse(fs.readFileSync(path.join(vaultPath, UNDO_FILE), "utf-8"));
    return Array.isArray(data) ? (data as AppliedChange[][]) : [];
  } catch {
    return [];
  }
}

function saveUndo(vaultPath: string, batches: AppliedChange[][]): void {
  const file = path.join(vaultPath, UNDO_FILE);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(batches), "utf-8");
}

export type UndoResult =
  | { ok: true; count: number; changes: Change[] }
  | { ok: false; conflicts: string[]; error: string };

/** Reverse the last applied batch, unless a note has been edited since. */
export function undoLastBatch(vaultPath: string): UndoResult {
  const batches = loadUndo(vaultPath);
  const batch = batches.at(-1);
  if (!batch) return { ok: false, conflicts: [], error: "No AI changes to undo" };

  const conflicts = batch
    .filter((c) => {
      if (diskText(vaultPath, c.path) !== c.after) return true;
      return c.from !== undefined && !sameFile(vaultPath, c.from, c.path) && diskText(vaultPath, c.from) !== null;
    })
    .map((c) => c.path);
  if (conflicts.length > 0) {
    return { ok: false, conflicts, error: `Edited since: ${conflicts.join(", ")}` };
  }

  try {
    for (const change of [...batch].reverse()) {
      const abs = path.join(vaultPath, change.path);
      if (change.before === null) {
        deleteNote(vaultPath, abs);
        continue;
      }
      const original = path.join(vaultPath, change.from ?? change.path);
      fs.mkdirSync(path.dirname(original), { recursive: true });
      if (change.from) fs.renameSync(abs, original);
      fs.writeFileSync(original, change.before, "utf-8");
      if (change.trashPath) fs.rmSync(path.join(vaultPath, change.trashPath), { force: true });
    }
  } catch (err) {
    return { ok: false, conflicts: [], error: (err as Error).message };
  }
  saveUndo(vaultPath, batches.slice(0, -1));
  return { ok: true, count: batch.length, changes: batch };
}
