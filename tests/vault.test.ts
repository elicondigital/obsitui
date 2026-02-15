import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import {
  scanVault,
  loadNote,
  flattenNotes,
  flattenVisible,
  resolveLink,
  isFolder,
  isNote,
  type VaultNote,
  type VaultFolder,
} from "../src/lib/vault.js";

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "obsitui-vault-test-"));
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

describe("scanVault", () => {
  it("scans an empty vault", () => {
    const vault = scanVault(tmpDir);
    expect(vault.children).toHaveLength(0);
    expect(vault.expanded).toBe(true); // root is expanded
  });

  it("finds markdown files", () => {
    createNote("hello", "# Hello");
    createNote("world", "# World");

    const vault = scanVault(tmpDir);
    expect(vault.children).toHaveLength(2);
    expect(vault.children.every(isNote)).toBe(true);
  });

  it("ignores non-markdown files", () => {
    createNote("note", "# Note");
    fs.writeFileSync(path.join(tmpDir, "image.png"), "binary");

    const vault = scanVault(tmpDir);
    expect(vault.children).toHaveLength(1);
  });

  it("scans subdirectories", () => {
    createNote("root-note", "# Root");
    createNote("sub-note", "# Sub", "subfolder");

    const vault = scanVault(tmpDir);
    expect(vault.children).toHaveLength(2); // subfolder + root-note
    const folder = vault.children.find(isFolder);
    expect(folder).toBeDefined();
    expect(folder!.name).toBe("subfolder");
  });

  it("ignores .obsidian, .git, .trash directories", () => {
    fs.mkdirSync(path.join(tmpDir, ".obsidian"));
    fs.mkdirSync(path.join(tmpDir, ".git"));
    fs.mkdirSync(path.join(tmpDir, ".trash"));
    createNote("note", "# Note");

    const vault = scanVault(tmpDir);
    expect(vault.children).toHaveLength(1);
    expect(isNote(vault.children[0]!)).toBe(true);
  });

  it("throws for non-existent path", () => {
    expect(() => scanVault("/nonexistent/path")).toThrow();
  });
});

describe("loadNote", () => {
  it("loads note content", () => {
    createNote("test", "# Test\n\nContent here");
    const vault = scanVault(tmpDir);
    const notes = flattenNotes(vault);
    const loaded = loadNote(notes[0]!);

    expect(loaded.content).toContain("# Test");
    expect(loaded.content).toContain("Content here");
  });

  it("parses frontmatter", () => {
    createNote("test", "---\ntitle: My Note\ntags: [a, b]\n---\n\n# Content");
    const vault = scanVault(tmpDir);
    const notes = flattenNotes(vault);
    const loaded = loadNote(notes[0]!);

    expect(loaded.frontmatter?.title).toBe("My Note");
    expect(loaded.tags).toContain("a");
    expect(loaded.tags).toContain("b");
  });

  it("extracts wiki-links", () => {
    createNote("test", "See [[Other Note]] and [[Another|alias]]");
    const vault = scanVault(tmpDir);
    const notes = flattenNotes(vault);
    const loaded = loadNote(notes[0]!);

    expect(loaded.links).toContain("Other Note");
    expect(loaded.links).toContain("Another");
  });

  it("extracts inline tags", () => {
    createNote("test", "This has #tag1 and #tag2/nested");
    const vault = scanVault(tmpDir);
    const notes = flattenNotes(vault);
    const loaded = loadNote(notes[0]!);

    expect(loaded.tags).toContain("tag1");
    expect(loaded.tags).toContain("tag2/nested");
  });

  it("does not extract tags from code blocks", () => {
    createNote("test", "Normal #real\n```\n#fake\n```");
    const vault = scanVault(tmpDir);
    const notes = flattenNotes(vault);
    const loaded = loadNote(notes[0]!);

    expect(loaded.tags).toContain("real");
    expect(loaded.tags).not.toContain("fake");
  });

  it("handles missing files gracefully", () => {
    const note: VaultNote = {
      path: path.join(tmpDir, "nonexistent.md"),
      relativePath: "nonexistent.md",
      name: "nonexistent",
    };
    const loaded = loadNote(note);
    expect(loaded.content).toContain("could not read file");
  });
});

describe("flattenNotes", () => {
  it("returns all notes in the vault", () => {
    createNote("a", "# A");
    createNote("b", "# B");
    createNote("c", "# C", "sub");

    const vault = scanVault(tmpDir);
    const notes = flattenNotes(vault);
    expect(notes).toHaveLength(3);
  });
});

describe("flattenVisible", () => {
  it("includes depth information", () => {
    createNote("note", "# Note");
    createNote("sub-note", "# Sub", "folder");

    const vault = scanVault(tmpDir);
    const visible = flattenVisible(vault);

    // Root is expanded, so we see folder + note at depth 0
    const depths = visible.map((v) => v.depth);
    expect(depths).toContain(0);
  });

  it("respects collapsed folders", () => {
    createNote("root", "# Root");
    createNote("child", "# Child", "folder");

    const vault = scanVault(tmpDir);
    // Folder starts collapsed (not root)
    const visible = flattenVisible(vault);
    const folderEntry = visible.find((v) => isFolder(v.entry) && v.entry.name === "folder");
    expect(folderEntry).toBeDefined();

    // Since folder is collapsed, its children should not be visible
    const childEntry = visible.find((v) => isNote(v.entry) && (v.entry as VaultNote).name === "child");
    expect(childEntry).toBeUndefined();
  });
});

describe("resolveLink", () => {
  it("resolves by exact basename", () => {
    createNote("Target", "# Target");
    createNote("Other", "# Other");

    const vault = scanVault(tmpDir);
    const notes = flattenNotes(vault);
    const result = resolveLink(notes, "Target");
    expect(result).not.toBeNull();
    expect(result!.name).toBe("Target");
  });

  it("resolves case-insensitively", () => {
    createNote("MyNote", "# My Note");

    const vault = scanVault(tmpDir);
    const notes = flattenNotes(vault);
    const result = resolveLink(notes, "mynote");
    expect(result).not.toBeNull();
    expect(result!.name).toBe("MyNote");
  });

  it("strips .md extension from target", () => {
    createNote("Note", "# Note");

    const vault = scanVault(tmpDir);
    const notes = flattenNotes(vault);
    const result = resolveLink(notes, "Note.md");
    expect(result).not.toBeNull();
  });

  it("strips heading references", () => {
    createNote("Note", "# Note");

    const vault = scanVault(tmpDir);
    const notes = flattenNotes(vault);
    const result = resolveLink(notes, "Note#section");
    expect(result).not.toBeNull();
  });

  it("returns null for non-existent target", () => {
    createNote("Note", "# Note");

    const vault = scanVault(tmpDir);
    const notes = flattenNotes(vault);
    const result = resolveLink(notes, "NonExistent");
    expect(result).toBeNull();
  });
});
