import * as path from "node:path";
import type { VaultFolder, VaultNote } from "./vault.js";
import { flattenNotes, loadNote } from "./vault.js";
import type { BacklinkEntry } from "./backlinks.js";
import type { TagEntry } from "../components/TagBrowser.js";

/**
 * Cached vault index — loads all notes once and provides
 * fast access to backlinks, tags, and full-text search.
 */
export class VaultIndex {
  private noteCache = new Map<string, VaultNote>();
  private backlinkIndex = new Map<string, BacklinkEntry[]>();
  private tagIndex = new Map<string, VaultNote[]>();
  private tagCounts: TagEntry[] = [];
  private allNotesFlat: VaultNote[] = [];

  constructor(vault: VaultFolder) {
    this.rebuild(vault);
  }

  /**
   * Rebuild the entire index from a vault tree.
   * Single pass: loads each note once, extracts links, tags, backlinks.
   */
  rebuild(vault: VaultFolder): void {
    this.noteCache.clear();
    this.backlinkIndex.clear();
    this.tagIndex.clear();
    this.allNotesFlat = flattenNotes(vault);

    const tagCountMap = new Map<string, number>();

    for (const note of this.allNotesFlat) {
      const loaded = loadNote(note);
      this.noteCache.set(note.path, loaded);

      // Index tags
      if (loaded.tags) {
        for (const tag of loaded.tags) {
          tagCountMap.set(tag, (tagCountMap.get(tag) ?? 0) + 1);
          if (!this.tagIndex.has(tag)) {
            this.tagIndex.set(tag, []);
          }
          this.tagIndex.get(tag)!.push(loaded);
        }
      }

      // Index backlinks
      if (loaded.links && loaded.content) {
        for (const linkTarget of loaded.links) {
          const normalizedTarget = path.basename(linkTarget).toLowerCase();
          if (!this.backlinkIndex.has(normalizedTarget)) {
            this.backlinkIndex.set(normalizedTarget, []);
          }

          // Find context line
          const lines = loaded.content.split("\n");
          const contextLine =
            lines.find((line) => line.includes(`[[${linkTarget}`)) ?? "";

          this.backlinkIndex.get(normalizedTarget)!.push({
            source: { ...loaded, content: undefined },
            context: contextLine.trim().slice(0, 120),
          });
        }
      }
    }

    // Build sorted tag counts
    this.tagCounts = [...tagCountMap.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count);
  }

  /** Get a cached loaded note (or load it fresh if not cached). */
  getNote(notePath: string): VaultNote | null {
    if (this.noteCache.has(notePath)) {
      return this.noteCache.get(notePath)!;
    }
    // Try to find and load
    const note = this.allNotesFlat.find((n) => n.path === notePath);
    if (note) {
      const loaded = loadNote(note);
      this.noteCache.set(notePath, loaded);
      return loaded;
    }
    return null;
  }

  /** Get a loaded note by its name. */
  getNoteByName(name: string): VaultNote | null {
    const lower = name.toLowerCase();
    for (const note of this.noteCache.values()) {
      if (note.name.toLowerCase() === lower) return note;
    }
    return null;
  }

  /** Get all notes (flattened, loaded). */
  getAllNotes(): VaultNote[] {
    return this.allNotesFlat;
  }

  /** Get all loaded notes from cache. */
  getAllLoadedNotes(): VaultNote[] {
    return [...this.noteCache.values()];
  }

  /** Get backlinks for a note by name. */
  getBacklinks(noteName: string): BacklinkEntry[] {
    return this.backlinkIndex.get(noteName.toLowerCase()) ?? [];
  }

  /** Get all tag entries sorted by count. */
  getTags(): TagEntry[] {
    return this.tagCounts;
  }

  /** Get notes for a specific tag. */
  getNotesForTag(tag: string): VaultNote[] {
    return this.tagIndex.get(tag) ?? [];
  }

  /**
   * Full-text search across note contents.
   * Returns notes with matching lines and context.
   */
  searchContent(query: string): ContentSearchResult[] {
    if (!query) return [];
    const lower = query.toLowerCase();
    const results: ContentSearchResult[] = [];

    for (const note of this.noteCache.values()) {
      if (!note.content) continue;

      const lines = note.content.split("\n");
      const matches: ContentMatch[] = [];

      for (let i = 0; i < lines.length; i++) {
        if (lines[i]!.toLowerCase().includes(lower)) {
          matches.push({
            lineNumber: i + 1,
            line: lines[i]!.trim().slice(0, 120),
          });
        }
      }

      if (matches.length > 0) {
        results.push({ note, matches });
      }
    }

    // Sort by number of matches (most relevant first)
    results.sort((a, b) => b.matches.length - a.matches.length);
    return results;
  }
}

export interface ContentMatch {
  lineNumber: number;
  line: string;
}

export interface ContentSearchResult {
  note: VaultNote;
  matches: ContentMatch[];
}
