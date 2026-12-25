import * as fs from "node:fs";
import * as path from "node:path";
import { parseFrontmatter } from "./frontmatter.js";

export interface VaultNote {
  /** Absolute file path */
  path: string;
  /** Path relative to vault root */
  relativePath: string;
  /** File name without extension */
  name: string;
  /** Raw markdown content (loaded lazily) */
  content?: string;
  /** Lines in the file before `content` starts (i.e. the frontmatter) */
  bodyLine?: number;
  /** Parsed frontmatter */
  frontmatter?: Record<string, unknown>;
  /** Outgoing [[wiki-links]] found in the note */
  links?: string[];
  /** Tags found in frontmatter or inline #tags */
  tags?: string[];
}

export interface VaultFolder {
  name: string;
  path: string;
  relativePath: string;
  children: VaultEntry[];
  expanded: boolean;
}

export type VaultEntry = VaultFolder | VaultNote;

export function isFolder(entry: VaultEntry): entry is VaultFolder {
  return "children" in entry;
}

export function isNote(entry: VaultEntry): entry is VaultNote {
  return !("children" in entry);
}

const MARKDOWN_EXTENSIONS = new Set([".md", ".markdown"]);
const IGNORED_DIRS = new Set([".obsidian", ".git", ".trash", "node_modules"]);

/**
 * Recursively scan a directory to build the vault tree.
 */
export function scanVault(vaultPath: string): VaultFolder {
  const absPath = path.resolve(vaultPath);

  if (!fs.existsSync(absPath)) {
    throw new Error(`Vault path does not exist: ${absPath}`);
  }

  const visitedInodes = new Set<number>();
  return scanDir(absPath, absPath, visitedInodes);
}

function scanDir(
  dirPath: string,
  vaultRoot: string,
  visitedInodes: Set<number>,
): VaultFolder {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    // Permission denied, not a directory, etc.
    return {
      name: path.basename(dirPath),
      path: dirPath,
      relativePath: path.relative(vaultRoot, dirPath) || ".",
      children: [],
      expanded: false,
    };
  }

  // Symlink loop protection
  try {
    const stat = fs.statSync(dirPath);
    if (visitedInodes.has(stat.ino)) {
      return {
        name: path.basename(dirPath),
        path: dirPath,
        relativePath: path.relative(vaultRoot, dirPath) || ".",
        children: [],
        expanded: false,
      };
    }
    visitedInodes.add(stat.ino);
  } catch {
    // If stat fails, proceed cautiously
  }

  const children: VaultEntry[] = [];

  // Sort: folders first, then files, both alphabetically
  const sorted = [...entries].sort((a: fs.Dirent, b: fs.Dirent) => {
    if (a.isDirectory() && !b.isDirectory()) return -1;
    if (!a.isDirectory() && b.isDirectory()) return 1;
    return a.name.localeCompare(b.name);
  });

  for (const entry of sorted) {
    if (entry.name.startsWith(".")) continue;

    const fullPath = path.join(dirPath, entry.name);
    const relativePath = path.relative(vaultRoot, fullPath);

    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      children.push(scanDir(fullPath, vaultRoot, visitedInodes));
    } else if (MARKDOWN_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
      children.push({
        path: fullPath,
        relativePath,
        name: path.basename(entry.name, path.extname(entry.name)),
      });
    }
  }

  return {
    name: path.basename(dirPath),
    path: dirPath,
    relativePath: path.relative(vaultRoot, dirPath) || ".",
    children,
    expanded: dirPath === vaultRoot, // root starts expanded
  };
}

/**
 * Carry folder expansion over from a previous scan, so a refresh
 * does not collapse the sidebar.
 */
export function preserveExpanded(previous: VaultFolder, next: VaultFolder): VaultFolder {
  const open = new Set<string>();
  const collect = (folder: VaultFolder): void => {
    if (folder.expanded) open.add(folder.path);
    folder.children.filter(isFolder).forEach(collect);
  };
  collect(previous);
  const apply = (folder: VaultFolder): VaultFolder => ({
    ...folder,
    expanded: open.has(folder.path),
    children: folder.children.map((child) => (isFolder(child) ? apply(child) : child)),
  });
  return apply(next);
}

/**
 * Load and parse a note's content, frontmatter, links, and tags.
 * Returns the original note unchanged if loading fails.
 */
export function loadNote(note: VaultNote): VaultNote {
  let raw: string;
  try {
    raw = fs.readFileSync(note.path, "utf-8");
  } catch {
    return { ...note, content: "(could not read file)", links: [], tags: [] };
  }
  return parseNote(note, raw);
}

/** Fill in a note's content, frontmatter, links and tags from its raw text. */
export function parseNote(note: VaultNote, raw: string): VaultNote {
  let frontmatter: Record<string, unknown> = {};
  let content: string;
  let bodyLine = 0;

  try {
    const parsed = parseFrontmatter(raw);
    frontmatter = parsed.data;
    content = parsed.content;
    bodyLine = parsed.bodyLine;
  } catch {
    // Invalid YAML frontmatter — treat whole file as content
    frontmatter = {};
    content = raw;
  }

  // Extract [[wiki-links]]
  const linkRegex = /\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g;
  const links: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = linkRegex.exec(content)) !== null) {
    links.push(match[1]!.trim());
  }

  // Extract tags from frontmatter and inline
  const tags: string[] = [];

  // Frontmatter tags
  if (Array.isArray(frontmatter.tags)) {
    tags.push(...frontmatter.tags.map((t: unknown) => String(t)));
  } else if (typeof frontmatter.tags === "string") {
    tags.push(
      ...frontmatter.tags
        .split(",")
        .map((t: string) => t.trim())
        .filter(Boolean),
    );
  }

  // Strip fenced code blocks before extracting inline tags
  const contentWithoutCode = content.replace(/```[\s\S]*?```/g, "");
  const tagRegex = /(?:^|\s)#([a-zA-Z][\w/-]*)/g;
  while ((match = tagRegex.exec(contentWithoutCode)) !== null) {
    const tag = match[1]!;
    if (!tags.includes(tag)) {
      tags.push(tag);
    }
  }

  return {
    ...note,
    content,
    bodyLine,
    frontmatter,
    links,
    tags,
  };
}

/**
 * Flatten the vault tree into a list of notes.
 */
export function flattenNotes(folder: VaultFolder): VaultNote[] {
  const notes: VaultNote[] = [];
  for (const entry of folder.children) {
    if (isFolder(entry)) {
      notes.push(...flattenNotes(entry));
    } else {
      notes.push(entry);
    }
  }
  return notes;
}

/**
 * Flatten the vault tree into a list of visible entries
 * (respecting folder expanded state).
 */
export function flattenVisible(
  folder: VaultFolder,
  depth = 0,
): Array<{ entry: VaultEntry; depth: number }> {
  const result: Array<{ entry: VaultEntry; depth: number }> = [];
  for (const entry of folder.children) {
    result.push({ entry, depth });
    if (isFolder(entry) && entry.expanded) {
      result.push(...flattenVisible(entry, depth + 1));
    }
  }
  return result;
}

/**
 * Resolve a wiki-link target to a note in the vault.
 * Tries: exact relative path > basename match > case-insensitive basename.
 * Strips trailing .md if present in the link target.
 */
export function resolveLink(
  allNotes: VaultNote[],
  linkTarget: string,
): VaultNote | null {
  // Strip .md extension if present
  let target = linkTarget;
  if (target.endsWith(".md")) {
    target = target.slice(0, -3);
  }

  // Strip heading/block references
  const hashIdx = target.indexOf("#");
  if (hashIdx !== -1) {
    target = target.slice(0, hashIdx);
  }

  if (!target) return null;

  // 1. Exact relative path match (without extension)
  const exactMatch = allNotes.find(
    (n) => n.relativePath === `${target}.md` || n.relativePath === target,
  );
  if (exactMatch) return exactMatch;

  // 2. Basename match (case-sensitive)
  const basename = path.basename(target);
  const basenameMatch = allNotes.find((n) => n.name === basename);
  if (basenameMatch) return basenameMatch;

  // 3. Case-insensitive basename match
  const lowerBasename = basename.toLowerCase();
  const ciMatch = allNotes.find((n) => n.name.toLowerCase() === lowerBasename);
  if (ciMatch) return ciMatch;

  return null;
}
