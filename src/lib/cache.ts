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

  /**
   * Incrementally update the index for a single note.
   * Removes old data for this note and re-indexes it.
   * Much faster than rebuild() for single-note changes.
   */
  updateNote(note: VaultNote): void {
    const loaded = loadNote(note);
    const oldNote = this.noteCache.get(note.path);

    // Remove old backlink entries from this note
    if (oldNote?.links) {
      for (const linkTarget of oldNote.links) {
        const normalizedTarget = path.basename(linkTarget).toLowerCase();
        const entries = this.backlinkIndex.get(normalizedTarget);
        if (entries) {
          const filtered = entries.filter((e) => e.source.path !== note.path);
          if (filtered.length === 0) {
            this.backlinkIndex.delete(normalizedTarget);
          } else {
            this.backlinkIndex.set(normalizedTarget, filtered);
          }
        }
      }
    }

    // Remove old tags from this note
    if (oldNote?.tags) {
      for (const tag of oldNote.tags) {
        const notes = this.tagIndex.get(tag);
        if (notes) {
          const filtered = notes.filter((n) => n.path !== note.path);
          if (filtered.length === 0) {
            this.tagIndex.delete(tag);
          } else {
            this.tagIndex.set(tag, filtered);
          }
        }
      }
    }

    // Update note cache
    this.noteCache.set(note.path, loaded);

    // Update allNotesFlat
    const existingIdx = this.allNotesFlat.findIndex((n) => n.path === note.path);
    if (existingIdx >= 0) {
      this.allNotesFlat[existingIdx] = loaded;
    } else {
      this.allNotesFlat.push(loaded);
    }

    // Re-index tags
    const tagCountMap = new Map<string, number>();
    for (const [tag, notes] of this.tagIndex.entries()) {
      tagCountMap.set(tag, notes.length);
    }
    if (loaded.tags) {
      for (const tag of loaded.tags) {
        tagCountMap.set(tag, (tagCountMap.get(tag) ?? 0) + 1);
        if (!this.tagIndex.has(tag)) {
          this.tagIndex.set(tag, []);
        }
        this.tagIndex.get(tag)!.push(loaded);
      }
    }
    this.tagCounts = [...tagCountMap.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count);

    // Re-index backlinks
    if (loaded.links && loaded.content) {
      for (const linkTarget of loaded.links) {
        const normalizedTarget = path.basename(linkTarget).toLowerCase();
        if (!this.backlinkIndex.has(normalizedTarget)) {
          this.backlinkIndex.set(normalizedTarget, []);
        }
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

  /**
   * Remove a note from the index entirely.
   */
  removeNote(notePath: string): void {
    const note = this.noteCache.get(notePath);
    if (!note) return;

    // Remove backlinks
    if (note.links) {
      for (const linkTarget of note.links) {
        const normalizedTarget = path.basename(linkTarget).toLowerCase();
        const entries = this.backlinkIndex.get(normalizedTarget);
        if (entries) {
          const filtered = entries.filter((e) => e.source.path !== notePath);
          if (filtered.length === 0) {
            this.backlinkIndex.delete(normalizedTarget);
          } else {
            this.backlinkIndex.set(normalizedTarget, filtered);
          }
        }
      }
    }

    // Remove tags
    if (note.tags) {
      for (const tag of note.tags) {
        const notes = this.tagIndex.get(tag);
        if (notes) {
          const filtered = notes.filter((n) => n.path !== notePath);
          if (filtered.length === 0) {
            this.tagIndex.delete(tag);
          } else {
            this.tagIndex.set(tag, filtered);
          }
        }
      }
    }

    // Remove from cache and flat list
    this.noteCache.delete(notePath);
    this.allNotesFlat = this.allNotesFlat.filter((n) => n.path !== notePath);

    // Rebuild tag counts
    const tagCountMap = new Map<string, number>();
    for (const [tag, notes] of this.tagIndex.entries()) {
      tagCountMap.set(tag, notes.length);
    }
    this.tagCounts = [...tagCountMap.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count);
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
