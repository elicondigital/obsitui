import * as path from "node:path";
import type { VaultFolder, VaultNote } from "./vault.js";
import { flattenNotes, loadNote } from "./vault.js";

export interface BacklinkEntry {
  /** The note that contains the link */
  source: VaultNote;
  /** Context line where the link appears */
  context: string;
}

/**
 * Build a backlinks index for the entire vault.
 * Maps note name (lowercase) -> list of notes that link to it.
 */
export function buildBacklinksIndex(
  vault: VaultFolder,
): Map<string, BacklinkEntry[]> {
  const index = new Map<string, BacklinkEntry[]>();
  const allNotes = flattenNotes(vault);

  for (const note of allNotes) {
    const loaded = loadNote(note);
    if (!loaded.links || !loaded.content) continue;

    for (const linkTarget of loaded.links) {
      // Normalize: links can be "folder/name" or just "name"
      const normalizedTarget = path.basename(linkTarget).toLowerCase();

      if (!index.has(normalizedTarget)) {
        index.set(normalizedTarget, []);
      }

      // Find context line
      const lines = loaded.content.split("\n");
      const contextLine = lines.find((line) =>
        line.includes(`[[${linkTarget}`) 
      ) ?? "";

      index.get(normalizedTarget)!.push({
        source: { ...loaded, content: undefined }, // don't store full content in index
        context: contextLine.trim().slice(0, 120),
      });
    }
  }

  return index;
}

/**
 * Get backlinks for a specific note.
 */
export function getBacklinks(
  index: Map<string, BacklinkEntry[]>,
  note: VaultNote,
): BacklinkEntry[] {
  const key = note.name.toLowerCase();
  return index.get(key) ?? [];
}
