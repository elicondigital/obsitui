import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import {
  formatDailyDate,
  findDailyFolder,
  getOrCreateDailyNote,
  getAdjacentDailyNote,
} from "../src/lib/daily.js";
import { scanVault } from "../src/lib/vault.js";

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "obsitui-daily-test-"));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function createNote(name: string, content: string, subfolder?: string): string {
  const dir = subfolder ? path.join(tmpDir, subfolder) : tmpDir;
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const filePath = path.join(dir, `${name}.md`);
  fs.writeFileSync(filePath, content);
  return filePath;
}

describe("formatDailyDate", () => {
  it("formats a specific date correctly", () => {
    const date = new Date(2025, 5, 15); // June 15, 2025
    expect(formatDailyDate(date)).toBe("2025-06-15");
  });

  it("pads single-digit months and days", () => {
    const date = new Date(2025, 0, 3); // January 3, 2025
    expect(formatDailyDate(date)).toBe("2025-01-03");
  });
});

describe("findDailyFolder", () => {
  it("returns null when no daily folder exists", () => {
    const result = findDailyFolder(tmpDir);
    expect(result).toBeNull();
  });

  it('finds "Daily Notes" folder', () => {
    fs.mkdirSync(path.join(tmpDir, "Daily Notes"));
    const result = findDailyFolder(tmpDir);
    expect(result).toBe("Daily Notes");
  });

  it('finds "Journal" folder', () => {
    fs.mkdirSync(path.join(tmpDir, "Journal"));
    const result = findDailyFolder(tmpDir);
    expect(result).toBe("Journal");
  });

  it("reads folder from Obsidian config", () => {
    const obsidianDir = path.join(tmpDir, ".obsidian");
    fs.mkdirSync(obsidianDir, { recursive: true });
    fs.writeFileSync(
      path.join(obsidianDir, "daily-notes.json"),
      JSON.stringify({ folder: "MyDiary" }),
    );
    fs.mkdirSync(path.join(tmpDir, "MyDiary"));

    const result = findDailyFolder(tmpDir);
    expect(result).toBe("MyDiary");
  });
});

describe("getOrCreateDailyNote", () => {
  it("creates a new daily note with correct content", () => {
    const vault = scanVault(tmpDir);
    const date = new Date(2025, 0, 15); // January 15, 2025
    const { note, created } = getOrCreateDailyNote(tmpDir, vault, date);

    expect(created).toBe(true);
    expect(note.name).toBe("2025-01-15");
    expect(note.content).toContain("# Wednesday, January 15, 2025");
    expect(note.content).toContain("## Tasks");
    expect(note.content).toContain("## Notes");
    expect(note.tags).toContain("daily");

    // Verify the file was actually created on disk
    const filePath = path.join(tmpDir, "Daily Notes", "2025-01-15.md");
    expect(fs.existsSync(filePath)).toBe(true);
  });

  it("returns existing note without creating a new one", () => {
    createNote("2025-01-15", "---\ntags: [daily]\n---\n\n# Existing note", "Daily Notes");
    const vault = scanVault(tmpDir);
    const date = new Date(2025, 0, 15);
    const { note, created } = getOrCreateDailyNote(tmpDir, vault, date);

    expect(created).toBe(false);
    expect(note.name).toBe("2025-01-15");
    expect(note.content).toContain("# Existing note");
  });

  it("reports created=true for new, created=false for existing", () => {
    const vault1 = scanVault(tmpDir);
    const date = new Date(2025, 2, 10); // March 10, 2025
    const first = getOrCreateDailyNote(tmpDir, vault1, date);
    expect(first.created).toBe(true);

    const vault2 = scanVault(tmpDir);
    const second = getOrCreateDailyNote(tmpDir, vault2, date);
    expect(second.created).toBe(false);
  });
});

describe("getAdjacentDailyNote", () => {
  it("returns previous daily note", () => {
    createNote("2025-01-13", "# Day 1", "Daily Notes");
    createNote("2025-01-14", "# Day 2", "Daily Notes");
    createNote("2025-01-15", "# Day 3", "Daily Notes");
    const vault = scanVault(tmpDir);

    const prev = getAdjacentDailyNote(vault, "2025-01-15", "prev");
    expect(prev).not.toBeNull();
    expect(prev!.name).toBe("2025-01-14");
  });

  it("returns next daily note", () => {
    createNote("2025-01-13", "# Day 1", "Daily Notes");
    createNote("2025-01-14", "# Day 2", "Daily Notes");
    createNote("2025-01-15", "# Day 3", "Daily Notes");
    const vault = scanVault(tmpDir);

    const next = getAdjacentDailyNote(vault, "2025-01-13", "next");
    expect(next).not.toBeNull();
    expect(next!.name).toBe("2025-01-14");
  });

  it("returns null at boundaries", () => {
    createNote("2025-01-13", "# Day 1", "Daily Notes");
    createNote("2025-01-14", "# Day 2", "Daily Notes");
    const vault = scanVault(tmpDir);

    const prevAtStart = getAdjacentDailyNote(vault, "2025-01-13", "prev");
    expect(prevAtStart).toBeNull();

    const nextAtEnd = getAdjacentDailyNote(vault, "2025-01-14", "next");
    expect(nextAtEnd).toBeNull();
  });

  it("returns null for non-existent date", () => {
    createNote("2025-01-13", "# Day 1", "Daily Notes");
    createNote("2025-01-14", "# Day 2", "Daily Notes");
    const vault = scanVault(tmpDir);

    const result = getAdjacentDailyNote(vault, "2025-01-20", "prev");
    expect(result).toBeNull();
  });
});
