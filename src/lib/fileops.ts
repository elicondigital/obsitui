import * as fs from "node:fs";
import * as path from "node:path";
import { spawnSync } from "node:child_process";
import matter from "gray-matter";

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
 * Rename a note. Updates the file on disk.
 */
export function renameNote(
  oldPath: string,
  newName: string,
): string {
  const dir = path.dirname(oldPath);
  const ext = path.extname(oldPath);
  const newPath = path.join(dir, `${newName}${ext}`);

  if (fs.existsSync(newPath)) {
    throw new Error(`File already exists: ${newName}${ext}`);
  }

  fs.renameSync(oldPath, newPath);
  return newPath;
}

/**
 * Delete a note (move to .trash if Obsidian-style, otherwise unlink).
 * Deduplicates file names in .trash to avoid overwrites.
 */
export function deleteNote(
  vaultPath: string,
  notePath: string,
): void {
  const trashDir = path.join(vaultPath, ".trash");

  if (fs.existsSync(trashDir)) {
    const fileName = path.basename(notePath);
    let trashPath = path.join(trashDir, fileName);

    // Deduplicate: if file exists in trash, append counter
    if (fs.existsSync(trashPath)) {
      const ext = path.extname(fileName);
      const base = path.basename(fileName, ext);
      let counter = 1;
      while (fs.existsSync(trashPath)) {
        trashPath = path.join(trashDir, `${base} ${counter}${ext}`);
        counter++;
      }
    }

    fs.renameSync(notePath, trashPath);
  } else {
    fs.unlinkSync(notePath);
  }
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
  const raw = fs.readFileSync(filePath, "utf-8");
  const parsed = matter(raw);

  // Normalize tag — strip leading #
  const normalizedTag = tag.replace(/^#/, "");

  // Get or create tags array
  let tags: string[] = [];
  if (Array.isArray(parsed.data.tags)) {
    tags = parsed.data.tags.map((t: unknown) => String(t));
  } else if (typeof parsed.data.tags === "string") {
    tags = parsed.data.tags.split(",").map((t: string) => t.trim()).filter(Boolean);
  }

  // Check if tag already exists
  if (tags.includes(normalizedTag)) {
    return false;
  }

  tags.push(normalizedTag);
  parsed.data.tags = tags;

  const output = matter.stringify(parsed.content, parsed.data);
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
