import * as fs from "node:fs";
import * as path from "node:path";
import { spawnSync } from "node:child_process";
import type { VaultNote } from "./vault.js";
import { insertTag } from "./frontmatter.js";
import { planLinkUpdates } from "./links.js";

/**
 * Create a new note in the vault.
 */
export function createNote(
  vaultPath: string,
  relativePath: string,
  content?: string,
): string {
  const fullPath = path.join(vaultPath, relativePath);
  const dir = path.dirname(fullPath);

  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  // Add .md extension if missing
  const filePath = fullPath.endsWith(".md") ? fullPath : `${fullPath}.md`;

  if (fs.existsSync(filePath)) {
    throw new Error(`File already exists: ${relativePath}`);
  }

  const defaultContent =
    content ??
    `---
created: ${new Date().toISOString().split("T")[0]}
tags: []
---

# ${path.basename(relativePath, ".md")}

`;

  fs.writeFileSync(filePath, defaultContent, "utf-8");
  return filePath;
}

/**
 * Rename a note within its folder and update every [[wiki-link]] to it.
 */
export function renameNoteWithLinks(
  notes: VaultNote[],
  note: VaultNote,
  newName: string,
): { newPath: string; updated: string[] } {
  if (!newName.trim() || /[\\/[\]#^|]/.test(newName)) {
    throw new Error("Invalid note name: it cannot be empty or contain / \\ [ ] # ^ |");
  }
  const ext = path.extname(note.path);
  const newPath = path.join(path.dirname(note.path), `${newName}${ext}`);
  const newRel = path.join(path.dirname(note.relativePath), `${newName}${ext}`);
  const caseOnly = newPath.toLowerCase() === note.path.toLowerCase();
  if (fs.existsSync(newPath) && !caseOnly) {
    throw new Error(`File already exists: ${newName}${ext}`);
  }

  const absolute = new Map(notes.map((n) => [n.relativePath, n.path]));
  const edits = planLinkUpdates(notes, note.relativePath, newRel, (n) => {
    try {
      return fs.readFileSync(n.path, "utf-8");
    } catch {
      return null;
    }
  });

  fs.renameSync(note.path, newPath);
  const updated: string[] = [];
  for (const edit of edits) {
    const self = edit.relativePath === note.relativePath;
    fs.writeFileSync(self ? newPath : absolute.get(edit.relativePath)!, edit.after, "utf-8");
    if (!self) updated.push(edit.relativePath);
  }
  return { newPath, updated };
}

/**
 * Delete a note by moving it to the vault's .trash folder.
 * Deduplicates file names in .trash to avoid overwrites.
 * Returns where the note ended up.
 */
export function deleteNote(vaultPath: string, notePath: string): string {
  const trashDir = path.join(vaultPath, ".trash");
  fs.mkdirSync(trashDir, { recursive: true });

  const { name, ext } = path.parse(notePath);
  let trashPath = path.join(trashDir, `${name}${ext}`);
  for (let counter = 1; fs.existsSync(trashPath); counter++) {
    trashPath = path.join(trashDir, `${name} ${counter}${ext}`);
  }
  fs.renameSync(notePath, trashPath);
  return trashPath;
}

/**
 * Open a file in the user's $EDITOR synchronously.
 * The caller MUST unmount Ink before calling this and re-render after.
 * Returns the editor's exit code.
 */
export function openInEditorSync(filePath: string): number {
  const editor = process.env.EDITOR || process.env.VISUAL || "vi";
  const result = spawnSync(editor, [filePath], {
    stdio: "inherit",
  });
  return result.status ?? 1;
}

/**
 * Add a tag to a note's frontmatter.
 * If the note has no frontmatter, creates one with the tag.
 * Returns true if the tag was added, false if it already existed.
 */
export function addTagToFrontmatter(filePath: string, tag: string): boolean {
  const output = insertTag(fs.readFileSync(filePath, "utf-8"), tag.replace(/^#/, ""));
  if (output === null) return false;
  fs.writeFileSync(filePath, output, "utf-8");
  return true;
}

/**
 * Append a wiki-link reference to the end of a note.
 * Adds it as a "Related" section if one doesn't exist, or appends to existing.
 */
export function appendLinkToNote(filePath: string, linkTarget: string): void {
  const raw = fs.readFileSync(filePath, "utf-8");
  const wikiLink = `[[${linkTarget}]]`;

  // Check if link already exists in note
  if (raw.includes(wikiLink)) {
    return;
  }

  // Look for an existing "Related" or "See also" section
  const relatedPattern = /^##?\s*(Related|See [Aa]lso|Links)\s*$/m;
  const match = raw.match(relatedPattern);

  let output: string;
  if (match && match.index !== undefined) {
    // Append under the existing section
    const insertPos = match.index + match[0].length;
    output = raw.slice(0, insertPos) + `\n- ${wikiLink}` + raw.slice(insertPos);
  } else {
    // Add a new "Related" section at the end
    const trimmed = raw.trimEnd();
    output = `${trimmed}\n\n## Related\n\n- ${wikiLink}\n`;
  }

  fs.writeFileSync(filePath, output, "utf-8");
}
