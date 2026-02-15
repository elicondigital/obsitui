import * as fs from "node:fs";
import * as path from "node:path";

const CONFIG_FILE = ".obsitui.json";

export interface ObsituiConfig {
  bookmarks: string[];
  pinnedNotes: string[];
}

function configPath(vaultPath: string): string {
  return path.join(vaultPath, CONFIG_FILE);
}

/**
 * Read the obsitui config from .obsitui.json in the vault root.
 */
export function readConfig(vaultPath: string): ObsituiConfig {
  const p = configPath(vaultPath);
  try {
    if (fs.existsSync(p)) {
      const data = JSON.parse(fs.readFileSync(p, "utf-8"));
      return {
        bookmarks: Array.isArray(data.bookmarks) ? data.bookmarks : [],
        pinnedNotes: Array.isArray(data.pinnedNotes) ? data.pinnedNotes : [],
      };
    }
  } catch {
    // Ignore parse errors
  }
  return { bookmarks: [], pinnedNotes: [] };
}

/**
 * Write the obsitui config to .obsitui.json in the vault root.
 */
export function writeConfig(vaultPath: string, config: ObsituiConfig): void {
  const p = configPath(vaultPath);
  fs.writeFileSync(p, JSON.stringify(config, null, 2) + "\n", "utf-8");
}

/**
 * Toggle a bookmark (add if not present, remove if present).
 * Returns true if the note is now bookmarked, false if removed.
 */
export function toggleBookmark(
  vaultPath: string,
  relativePath: string,
): boolean {
  const config = readConfig(vaultPath);
  const idx = config.bookmarks.indexOf(relativePath);
  if (idx !== -1) {
    config.bookmarks.splice(idx, 1);
    writeConfig(vaultPath, config);
    return false;
  }
  config.bookmarks.push(relativePath);
  writeConfig(vaultPath, config);
  return true;
}

/**
 * Check if a note is bookmarked.
 */
export function isBookmarked(vaultPath: string, relativePath: string): boolean {
  const config = readConfig(vaultPath);
  return config.bookmarks.includes(relativePath);
}

/**
 * Toggle a note's pinned state.
 * Returns true if the note is now pinned, false if unpinned.
 */
export function togglePin(
  vaultPath: string,
  relativePath: string,
): boolean {
  const config = readConfig(vaultPath);
  const idx = config.pinnedNotes.indexOf(relativePath);
  if (idx !== -1) {
    config.pinnedNotes.splice(idx, 1);
    writeConfig(vaultPath, config);
    return false;
  }
  config.pinnedNotes.push(relativePath);
  writeConfig(vaultPath, config);
  return true;
}

/**
 * Move a bookmark up or down in the list.
 */
export function reorderBookmark(
  vaultPath: string,
  relativePath: string,
  direction: "up" | "down",
): void {
  const config = readConfig(vaultPath);
  const idx = config.bookmarks.indexOf(relativePath);
  if (idx === -1) return;

  const newIdx = direction === "up" ? idx - 1 : idx + 1;
  if (newIdx < 0 || newIdx >= config.bookmarks.length) return;

  // Swap
  const tmp = config.bookmarks[newIdx]!;
  config.bookmarks[newIdx] = config.bookmarks[idx]!;
  config.bookmarks[idx] = tmp;

  writeConfig(vaultPath, config);
}
