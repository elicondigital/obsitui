import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { scanVault, flattenNotes, loadNote, preserveExpanded, isFolder } from "../src/lib/vault.js";
import { openEditorFile, saveEditorFile, insertChar, createEditorState } from "../src/lib/editor.js";
import { buildKanbanBoard, toggleTaskStatus } from "../src/lib/kanban.js";
import { addTagToFrontmatter, deleteNote, renameNoteWithLinks } from "../src/lib/fileops.js";
import { toggleBookmark, togglePin, readConfig } from "../src/lib/bookmarks.js";
import { parseFrontmatter } from "../src/lib/frontmatter.js";

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "safety-test-"));
});
afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function createNote(name: string, content: string, subfolder = ""): string {
  const dir = path.join(tmpDir, subfolder);
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, `${name}.md`);
  fs.writeFileSync(filePath, content, "utf-8");
  return filePath;
}
const read = (p: string) => fs.readFileSync(p, "utf-8");
const notes = () => flattenNotes(scanVault(tmpDir));
const find = (rel: string) => notes().find((n) => n.relativePath === rel)!;

describe("inline editor file handling", () => {
  const raw = "---\nstatus: active # keep\n---\nBody\n";

  it("keeps frontmatter when saving an edit", () => {
    const fp = createNote("A", raw);
    const { state, baseline } = openEditorFile(fp);
    const result = saveEditorFile(insertChar(state, "Z"), fp, baseline);
    expect(result.status).toBe("saved");
    expect(read(fp)).toBe("---\nstatus: active # keep\n---\nZBody\n");
  });

  it("starts the cursor on the first line after frontmatter", () => {
    const { state } = openEditorFile(createNote("A", raw));
    expect(state.cursor).toEqual({ line: 3, col: 0 });
  });

  it("refuses to overwrite a change made on disk since opening", () => {
    const fp = createNote("A", raw);
    const { state, baseline } = openEditorFile(fp);
    fs.writeFileSync(fp, raw + "synced\n");
    expect(saveEditorFile(insertChar(state, "Z"), fp, baseline).status).toBe("conflict");
    expect(read(fp)).toBe(raw + "synced\n");
  });

  it("reports a conflict instead of recreating a deleted note", () => {
    const fp = createNote("A", raw);
    const { state, baseline } = openEditorFile(fp);
    fs.unlinkSync(fp);
    expect(saveEditorFile(state, fp, baseline).status).toBe("conflict");
    expect(fs.existsSync(fp)).toBe(false);
  });

  it("overwrites a disk change when forced", () => {
    const fp = createNote("A", raw);
    const { baseline } = openEditorFile(fp);
    fs.writeFileSync(fp, "other");
    expect(saveEditorFile(createEditorState("mine"), fp, baseline, true).status).toBe("saved");
    expect(read(fp)).toBe("mine");
  });
});

describe("kanban with frontmatter", () => {
  const raw = "---\ntags: [x]\nstatus: a\n---\n- [ ] one\n- [ ] two\n- [ ] three\n- [ ] four\n- [ ] five\n";

  it("toggles the selected task, not one offset by the frontmatter", () => {
    const fp = createNote("A", raw);
    const board = buildKanbanBoard([loadNote(find("A.md"))]);
    toggleTaskStatus(board.todo.find((t) => t.text === "five")!);
    expect(read(fp)).toBe(raw.replace("[ ] five", "[/] five"));
  });

  it("throws and leaves the file alone when the task has moved", () => {
    const fp = createNote("A", raw);
    const board = buildKanbanBoard([loadNote(find("A.md"))]);
    const shifted = raw.replace("- [ ] one", "- [ ] zero\n- [ ] one");
    fs.writeFileSync(fp, shifted);
    expect(() => toggleTaskStatus(board.todo[4]!)).toThrow(/changed/);
    expect(read(fp)).toBe(shifted);
  });
});

describe("renameNoteWithLinks", () => {
  it("rewrites plain, aliased, heading, embedded and path links", () => {
    createNote("Old", "x", "Sub");
    const a = createNote("A", "[[Old]] [[old|al]] [[Old#H|h]] ![[Old]] [[Sub/Old]] [[Older]]");
    const { updated } = renameNoteWithLinks(notes(), find("Sub/Old.md"), "New");
    expect(read(a)).toBe("[[New]] [[New|al]] [[New#H|h]] ![[New]] [[Sub/New]] [[Older]]");
    expect(updated).toEqual(["A.md"]);
    expect(fs.existsSync(path.join(tmpDir, "Sub/New.md"))).toBe(true);
  });

  it("rewrites links in frontmatter and leaves code alone", () => {
    createNote("Old", "x");
    const a = createNote("A", '---\nup: "[[Old]]"\n---\n`[[Old]]`\n```\n[[Old]]\n```\n[[Old]]\n');
    renameNoteWithLinks(notes(), find("Old.md"), "New");
    expect(read(a)).toBe('---\nup: "[[New]]"\n---\n`[[Old]]`\n```\n[[Old]]\n```\n[[New]]\n');
  });

  it("updates a note's links to itself", () => {
    createNote("Old", "see [[Old#Top]]");
    const { newPath } = renameNoteWithLinks(notes(), find("Old.md"), "New");
    expect(read(newPath)).toBe("see [[New#Top]]");
  });

  it("does not touch links that resolve to a different note of the same name", () => {
    createNote("Old", "x", "A");
    createNote("Old", "y", "B");
    const c = createNote("C", "[[B/Old]] [[A/Old]]");
    renameNoteWithLinks(notes(), find("B/Old.md"), "New");
    expect(read(c)).toBe("[[B/New]] [[A/Old]]");
  });

  it("uses a full path when the new name is already taken elsewhere", () => {
    createNote("New", "x", "A");
    createNote("Old", "y", "B");
    const c = createNote("C", "[[Old]]");
    renameNoteWithLinks(notes(), find("B/Old.md"), "New");
    expect(read(c)).toBe("[[B/New]]");
  });

  it("rejects names that escape the folder or break links", () => {
    createNote("Old", "x");
    for (const bad of ["../x", "a/b", "a|b", "a#b", "a]b", ""]) {
      expect(() => renameNoteWithLinks(notes(), find("Old.md"), bad)).toThrow(/Invalid note name/);
    }
  });
});

describe("frontmatter", () => {
  it("adding a tag leaves every other byte alone", () => {
    const fp = createNote("A", "---\ncreated: 2025-01-01 # keep\ntags: [x]\n---\nhi\n");
    addTagToFrontmatter(fp, "y");
    expect(read(fp)).toBe("---\ncreated: 2025-01-01 # keep\ntags: [x, y]\n---\nhi\n");
  });

  it("appends to a block list using its indentation", () => {
    const fp = createNote("A", "---\ntags:\n  - x\nstatus: a\n---\nhi\n");
    addTagToFrontmatter(fp, "y");
    expect(read(fp)).toBe("---\ntags:\n  - x\n  - y\nstatus: a\n---\nhi\n");
  });

  it("never executes JavaScript frontmatter", () => {
    const g = globalThis as Record<string, unknown>;
    delete g.PWNED;
    const fp = createNote("A", "---js\n{ x: (globalThis.PWNED = 1) }\n---\nhi\n");
    loadNote(find("A.md"));
    expect(() => addTagToFrontmatter(fp, "y")).toThrow(/Unsupported/);
    expect(g.PWNED).toBeUndefined();
  });

  it("reports how many lines precede the body", () => {
    expect(parseFrontmatter("---\na: 1\n---\nBody\n").bodyLine).toBe(3);
    expect(parseFrontmatter("Body\n").bodyLine).toBe(0);
  });
});

describe("config and trash", () => {
  it("keeps the ai section when toggling bookmarks and pins", () => {
    const cfg = path.join(tmpDir, ".obsitui.json");
    fs.writeFileSync(cfg, JSON.stringify({ ai: { chatProvider: "ollama" } }));
    toggleBookmark(tmpDir, "A.md");
    togglePin(tmpDir, "A.md");
    expect(JSON.parse(read(cfg)).ai).toEqual({ chatProvider: "ollama" });
    expect(readConfig(tmpDir).bookmarks).toEqual(["A.md"]);
  });

  it("does not overwrite a config file it cannot parse", () => {
    const cfg = path.join(tmpDir, ".obsitui.json");
    fs.writeFileSync(cfg, "{ broken");
    expect(() => toggleBookmark(tmpDir, "A.md")).toThrow();
    expect(read(cfg)).toBe("{ broken");
  });

  it("moves deleted notes to .trash even when it does not exist yet", () => {
    const fp = createNote("A", "x");
    deleteNote(tmpDir, fp);
    expect(read(path.join(tmpDir, ".trash/A.md"))).toBe("x");
  });
});

describe("preserveExpanded", () => {
  it("keeps folders open across a rescan", () => {
    createNote("A", "x", "Sub");
    const before = scanVault(tmpDir);
    for (const c of before.children) if (isFolder(c)) c.expanded = true;
    const after = preserveExpanded(before, scanVault(tmpDir));
    expect(after.children.filter(isFolder).map((f) => f.expanded)).toEqual([true]);
  });
});
