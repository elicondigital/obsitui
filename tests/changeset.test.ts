import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import {
  safeNotePath, stageWrite, stageMove, stageDelete, currentText,
  applyChanges, undoLastBatch, type Change,
} from "../src/lib/ai/changeset.js";

let tmpDir: string;
beforeEach(() => { tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "changes-test-")); });
afterEach(() => { fs.rmSync(tmpDir, { recursive: true, force: true }); });

const abs = (rel: string) => path.join(tmpDir, rel);
const put = (rel: string, text: string) => {
  fs.mkdirSync(path.dirname(abs(rel)), { recursive: true });
  fs.writeFileSync(abs(rel), text);
};
const read = (rel: string) => fs.readFileSync(abs(rel), "utf-8");

describe("safeNotePath", () => {
  it("normalises and adds the extension", () => {
    expect(safeNotePath(tmpDir, "Sub/./Note")).toBe("Sub/Note.md");
  });
  it("rejects paths outside the vault, hidden folders and other file types", () => {
    for (const bad of ["../x.md", "/etc/x.md", "a/../../x.md", ".obsidian/x.md", ".trash/x.md", ""]) {
      expect(() => safeNotePath(tmpDir, bad), bad).toThrow();
    }
  });
  it("rejects a path that leaves the vault through a symlink", () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "outside-"));
    fs.symlinkSync(outside, abs("link"));
    expect(() => safeNotePath(tmpDir, "link/x.md")).toThrow(/outside/);
    expect(() => safeNotePath(tmpDir, "link/new/x.md")).toThrow(/outside/);
    fs.writeFileSync(path.join(outside, "s.md"), "secret");
    fs.symlinkSync(path.join(outside, "s.md"), abs("s.md"));
    expect(() => safeNotePath(tmpDir, "s.md")).toThrow(/outside/);
    fs.rmSync(outside, { recursive: true });
  });
});

describe("staging", () => {
  it("never touches disk, and reads back staged text", () => {
    put("A.md", "one");
    const c = stageWrite([], tmpDir, "A.md", "two");
    expect(read("A.md")).toBe("one");
    expect(currentText(c, tmpDir, "A.md")).toBe("two");
  });
  it("merges repeated edits against the original and drops no-ops", () => {
    put("A.md", "one");
    let c = stageWrite([], tmpDir, "A.md", "two");
    c = stageWrite(c, tmpDir, "A.md", "three");
    expect(c).toEqual([{ path: "A.md", before: "one", after: "three" }]);
    expect(stageWrite(c, tmpDir, "A.md", "one")).toEqual([]);
  });
  it("moves an edited note as one change", () => {
    put("A.md", "one");
    let c = stageWrite([], tmpDir, "A.md", "two");
    c = stageMove(c, tmpDir, "A.md", "B.md");
    expect(c).toEqual([{ path: "B.md", from: "A.md", before: "one", after: "two" }]);
    expect(currentText(c, tmpDir, "A.md")).toBeNull();
    expect(currentText(c, tmpDir, "B.md")).toBe("two");
  });
  it("refuses to move onto an existing note", () => {
    put("A.md", "a"); put("B.md", "b");
    expect(() => stageMove([], tmpDir, "A.md", "B.md")).toThrow(/exists/);
  });
  it("forgets a created note that is then deleted", () => {
    const c = stageWrite([], tmpDir, "New.md", "x");
    expect(stageDelete(c, tmpDir, "New.md")).toEqual([]);
  });
});

describe("applyChanges and undoLastBatch", () => {
  const batch = (): Change[] => {
    put("Edit.md", "old"); put("Gone.md", "bye"); put("Move.md", "m");
    let c = stageWrite([], tmpDir, "Edit.md", "new");
    c = stageWrite(c, tmpDir, "Deep/New.md", "fresh");
    c = stageDelete(c, tmpDir, "Gone.md");
    return stageMove(c, tmpDir, "Move.md", "Deep/Moved.md");
  };

  it("applies edits, creations, deletions and moves", () => {
    expect(applyChanges(tmpDir, batch())).toEqual({ ok: true });
    expect(read("Edit.md")).toBe("new");
    expect(read("Deep/New.md")).toBe("fresh");
    expect(read("Deep/Moved.md")).toBe("m");
    expect(fs.existsSync(abs("Move.md"))).toBe(false);
    expect(fs.existsSync(abs("Gone.md"))).toBe(false);
    expect(read(".trash/Gone.md")).toBe("bye");
  });

  it("applies nothing if any note changed since it was proposed", () => {
    const c = batch();
    put("Gone.md", "edited meanwhile");
    const result = applyChanges(tmpDir, c);
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.conflicts).toEqual(["Gone.md"]);
    expect(read("Edit.md")).toBe("old");
    expect(fs.existsSync(abs("Deep"))).toBe(false);
  });

  it("applies nothing if a new note's path got taken", () => {
    const c = stageWrite([], tmpDir, "New.md", "mine");
    put("New.md", "theirs");
    expect(applyChanges(tmpDir, c).ok).toBe(false);
    expect(read("New.md")).toBe("theirs");
  });

  it("undoes a whole batch", () => {
    applyChanges(tmpDir, batch());
    const result = undoLastBatch(tmpDir);
    expect(result).toMatchObject({ ok: true, count: 4 });
    expect(read("Edit.md")).toBe("old");
    expect(read("Gone.md")).toBe("bye");
    expect(read("Move.md")).toBe("m");
    expect(fs.existsSync(abs("Deep/New.md"))).toBe(false);
    expect(undoLastBatch(tmpDir)).toMatchObject({ ok: false });
  });

  it("refuses to undo over later edits", () => {
    applyChanges(tmpDir, batch());
    put("Edit.md", "newer work");
    const result = undoLastBatch(tmpDir);
    expect(result).toMatchObject({ ok: false, conflicts: ["Edit.md"] });
    expect(read("Edit.md")).toBe("newer work");
    expect(fs.existsSync(abs("Gone.md"))).toBe(false);
  });
});

describe("partial failures", () => {
  it("reports what was applied when a write fails midway", () => {
    put("A.md", "a"); put("B.md", "b");
    let c = stageWrite([], tmpDir, "A.md", "a2");
    c = stageWrite(c, tmpDir, "B.md", "b2");
    fs.chmodSync(abs("B.md"), 0o444);
    const result = applyChanges(tmpDir, c);
    expect(result).toMatchObject({ ok: false, applied: ["A.md"], conflicts: [] });
    fs.chmodSync(abs("B.md"), 0o644);
    expect(undoLastBatch(tmpDir).ok).toBe(true);
    expect(read("A.md")).toBe("a");
  });
});
