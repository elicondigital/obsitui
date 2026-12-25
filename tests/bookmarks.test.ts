import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import {
  readConfig,
  writeConfig,
  toggleBookmark,
  isBookmarked,
  reorderBookmark,
  togglePin,
  renameInConfig,
} from "../src/lib/bookmarks.js";

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "obsitui-test-"));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("readConfig", () => {
  it("returns empty bookmarks when no config file exists", () => {
    const config = readConfig(tmpDir);
    expect(config.bookmarks).toEqual([]);
  });

  it("reads existing config", () => {
    const configPath = path.join(tmpDir, ".obsitui.json");
    fs.writeFileSync(
      configPath,
      JSON.stringify({ bookmarks: ["note1.md", "note2.md"] }),
    );
    const config = readConfig(tmpDir);
    expect(config.bookmarks).toEqual(["note1.md", "note2.md"]);
  });

  it("handles malformed JSON gracefully", () => {
    const configPath = path.join(tmpDir, ".obsitui.json");
    fs.writeFileSync(configPath, "not json");
    const config = readConfig(tmpDir);
    expect(config.bookmarks).toEqual([]);
  });
});

describe("writeConfig", () => {
  it("writes config to .obsitui.json", () => {
    writeConfig(tmpDir, { bookmarks: ["a.md", "b.md"], pinnedNotes: [] });
    const raw = fs.readFileSync(path.join(tmpDir, ".obsitui.json"), "utf-8");
    const data = JSON.parse(raw);
    expect(data.bookmarks).toEqual(["a.md", "b.md"]);
  });
});

describe("toggleBookmark", () => {
  it("adds a bookmark when not present", () => {
    const added = toggleBookmark(tmpDir, "note.md");
    expect(added).toBe(true);
    expect(isBookmarked(tmpDir, "note.md")).toBe(true);
  });

  it("removes a bookmark when already present", () => {
    toggleBookmark(tmpDir, "note.md"); // add
    const removed = toggleBookmark(tmpDir, "note.md"); // remove
    expect(removed).toBe(false);
    expect(isBookmarked(tmpDir, "note.md")).toBe(false);
  });
});

describe("isBookmarked", () => {
  it("returns false for non-bookmarked notes", () => {
    expect(isBookmarked(tmpDir, "note.md")).toBe(false);
  });

  it("returns true for bookmarked notes", () => {
    toggleBookmark(tmpDir, "note.md");
    expect(isBookmarked(tmpDir, "note.md")).toBe(true);
  });
});

describe("reorderBookmark", () => {
  it("moves bookmark down", () => {
    toggleBookmark(tmpDir, "a.md");
    toggleBookmark(tmpDir, "b.md");
    toggleBookmark(tmpDir, "c.md");

    reorderBookmark(tmpDir, "a.md", "down");
    const config = readConfig(tmpDir);
    expect(config.bookmarks).toEqual(["b.md", "a.md", "c.md"]);
  });

  it("moves bookmark up", () => {
    toggleBookmark(tmpDir, "a.md");
    toggleBookmark(tmpDir, "b.md");
    toggleBookmark(tmpDir, "c.md");

    reorderBookmark(tmpDir, "c.md", "up");
    const config = readConfig(tmpDir);
    expect(config.bookmarks).toEqual(["a.md", "c.md", "b.md"]);
  });

  it("does nothing when moving first bookmark up", () => {
    toggleBookmark(tmpDir, "a.md");
    toggleBookmark(tmpDir, "b.md");

    reorderBookmark(tmpDir, "a.md", "up");
    const config = readConfig(tmpDir);
    expect(config.bookmarks).toEqual(["a.md", "b.md"]);
  });

  it("does nothing when moving last bookmark down", () => {
    toggleBookmark(tmpDir, "a.md");
    toggleBookmark(tmpDir, "b.md");

    reorderBookmark(tmpDir, "b.md", "down");
    const config = readConfig(tmpDir);
    expect(config.bookmarks).toEqual(["a.md", "b.md"]);
  });
});

describe("togglePin", () => {
  it("pins a note when not pinned", () => {
    const pinned = togglePin(tmpDir, "note.md");
    expect(pinned).toBe(true);
    const config = readConfig(tmpDir);
    expect(config.pinnedNotes).toContain("note.md");
  });

  it("unpins a note when already pinned", () => {
    togglePin(tmpDir, "note.md");
    const unpinned = togglePin(tmpDir, "note.md");
    expect(unpinned).toBe(false);
    const config = readConfig(tmpDir);
    expect(config.pinnedNotes).not.toContain("note.md");
  });

  it("pins are independent from bookmarks", () => {
    toggleBookmark(tmpDir, "note.md");
    togglePin(tmpDir, "note.md");
    const config = readConfig(tmpDir);
    expect(config.bookmarks).toContain("note.md");
    expect(config.pinnedNotes).toContain("note.md");

    // Unpinning should not affect bookmark
    togglePin(tmpDir, "note.md");
    const config2 = readConfig(tmpDir);
    expect(config2.bookmarks).toContain("note.md");
    expect(config2.pinnedNotes).not.toContain("note.md");
  });

  it("reads pinnedNotes from config file", () => {
    const configPath = path.join(tmpDir, ".obsitui.json");
    fs.writeFileSync(
      configPath,
      JSON.stringify({ bookmarks: [], pinnedNotes: ["a.md", "b.md"] }),
    );
    const config = readConfig(tmpDir);
    expect(config.pinnedNotes).toEqual(["a.md", "b.md"]);
  });
});

describe("renameInConfig", () => {
  it("moves bookmarks and pins to the new path, keeping order", () => {
    writeConfig(tmpDir, { bookmarks: ["a.md", "old.md", "b.md"], pinnedNotes: ["old.md"] });
    renameInConfig(tmpDir, "old.md", "new.md");
    expect(readConfig(tmpDir)).toEqual({ bookmarks: ["a.md", "new.md", "b.md"], pinnedNotes: ["new.md"] });
  });

  it("does not create a config file when nothing changes", () => {
    renameInConfig(tmpDir, "old.md", "new.md");
    expect(fs.existsSync(path.join(tmpDir, ".obsitui.json"))).toBe(false);
  });
});
