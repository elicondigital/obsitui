import type { VaultNote } from "./vault.js";

export interface SerializedHistory {
  paths: string[];
  position: number;
}

/**
 * Simple navigation history stack.
 * Supports back (Ctrl+O) and forward (Ctrl+I) like Vim's jumplist.
 */
export class NavigationHistory {
  private stack: VaultNote[] = [];
  private position = -1;
  private maxSize = 50;

  /** Push a new note onto the history. Truncates forward history. */
  push(note: VaultNote): void {
    // Don't push duplicates of current position
    if (this.position >= 0 && this.stack[this.position]?.path === note.path) {
      return;
    }

    // Truncate forward history
    this.stack = this.stack.slice(0, this.position + 1);
    this.stack.push(note);

    // Enforce max size
    if (this.stack.length > this.maxSize) {
      this.stack.shift();
    }

    this.position = this.stack.length - 1;
  }

  /** Go back. Returns the note or null if at the beginning. */
  back(): VaultNote | null {
    if (this.position <= 0) return null;
    this.position--;
    return this.stack[this.position] ?? null;
  }

  /** Go forward. Returns the note or null if at the end. */
  forward(): VaultNote | null {
    if (this.position >= this.stack.length - 1) return null;
    this.position++;
    return this.stack[this.position] ?? null;
  }

  /** Get the current note. */
  current(): VaultNote | null {
    return this.stack[this.position] ?? null;
  }

  /** Can go back? */
  canGoBack(): boolean {
    return this.position > 0;
  }

  /** Can go forward? */
  canGoForward(): boolean {
    return this.position < this.stack.length - 1;
  }

  /** Serialize history to paths for persistence across editor spawns. */
  serialize(): SerializedHistory {
    return {
      paths: this.stack.map((n) => n.path),
      position: this.position,
    };
  }

  /** Restore history from serialized data and a lookup function. */
  restore(data: SerializedHistory, lookup: (path: string) => VaultNote | undefined): void {
    const resolved: VaultNote[] = [];
    for (const p of data.paths) {
      const note = lookup(p);
      if (note) resolved.push(note);
    }
    this.stack = resolved;
    this.position = Math.min(data.position, resolved.length - 1);
  }
}
