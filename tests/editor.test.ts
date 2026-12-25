import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import {
  createEditorState,
  insertChar,
  insertNewline,
  deleteBack,
  deleteForward,
  moveCursor,
  getContent,
  saveEditorFile,
  // Vim mode transitions
  enterInsertMode,
  enterInsertAfter,
  enterInsertAtLineEnd,
  enterInsertAtLineStart,
  enterNormalMode,
  enterVisualMode,
  // Vim word motions
  findNextWordStart,
  findWordEnd,
  findPrevWordStart,
  // Vim line operations
  deleteLines,
  yankLines,
  pasteBelow,
  pasteAbove,
  openLineBelow,
  openLineAbove,
  joinLines,
  changeLine,
  // Vim delete/change with motions
  deleteToEndOfLine,
  deleteToStartOfLine,
  changeToEndOfLine,
  deleteToPosition,
  changeToPosition,
  // Vim misc
  findMatchingBracket,
  findCharForward,
  findCharBackward,
  // Visual mode
  deleteVisualSelection,
  changeVisualSelection,
  yankVisualSelection,
  pushUndo,
  undo,
  redo,
} from "../src/lib/editor.js";

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "editor-test-"));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

// ─── Basic operations (backward compat) ───

describe("createEditorState", () => {
  it("splits content into lines with vim normal mode", () => {
    const state = createEditorState("line1\nline2\nline3");
    expect(state.lines).toEqual(["line1", "line2", "line3"]);
    expect(state.cursor).toEqual({ line: 0, col: 0 });
    expect(state.dirty).toBe(false);
    expect(state.vimMode).toBe("normal");
    expect(state.pendingOp).toBeNull();
    expect(state.register).toEqual([]);
  });

  it("handles empty content", () => {
    const state = createEditorState("");
    expect(state.lines).toEqual([""]);
  });
});

describe("insertChar", () => {
  it("inserts at beginning of line", () => {
    let state = createEditorState("hello");
    state = enterInsertMode(state);
    const result = insertChar(state, "X");
    expect(result.lines[0]).toBe("Xhello");
    expect(result.cursor.col).toBe(1);
    expect(result.dirty).toBe(true);
  });

  it("inserts in middle of line", () => {
    let state = createEditorState("helo");
    state = { ...state, cursor: { line: 0, col: 3 } };
    const result = insertChar(state, "l");
    expect(result.lines[0]).toBe("hello");
  });
});

describe("insertNewline", () => {
  it("splits line at cursor with auto-indent", () => {
    let state = createEditorState("  hello world");
    state = { ...state, cursor: { line: 0, col: 7 } };
    const result = insertNewline(state);
    expect(result.lines).toEqual(["  hello", "   world"]);
    expect(result.cursor).toEqual({ line: 1, col: 2 });
  });
});

describe("deleteBack", () => {
  it("deletes character before cursor", () => {
    let state = createEditorState("hello");
    state = { ...state, cursor: { line: 0, col: 5 } };
    const result = deleteBack(state);
    expect(result.lines[0]).toBe("hell");
    expect(result.cursor.col).toBe(4);
  });

  it("joins lines when at beginning of line", () => {
    let state = createEditorState("hello\nworld");
    state = { ...state, cursor: { line: 1, col: 0 } };
    const result = deleteBack(state);
    expect(result.lines).toEqual(["helloworld"]);
    expect(result.cursor).toEqual({ line: 0, col: 5 });
  });
});

describe("deleteForward", () => {
  it("deletes character at cursor", () => {
    const state = createEditorState("hello");
    const result = deleteForward(state);
    expect(result.lines[0]).toBe("ello");
  });

  it("joins with next line at end of line", () => {
    let state = createEditorState("hello\nworld");
    state = { ...state, cursor: { line: 0, col: 5 } };
    const result = deleteForward(state);
    expect(result.lines).toEqual(["helloworld"]);
  });
});

describe("moveCursor", () => {
  it("moves in all directions", () => {
    let state = createEditorState("hello\nworld");
    state = enterInsertMode(state);
    state = { ...state, cursor: { line: 0, col: 3 } };
    expect(moveCursor(state, "left").cursor.col).toBe(2);
    expect(moveCursor(state, "right").cursor.col).toBe(4);
    expect(moveCursor(state, "down").cursor).toEqual({ line: 1, col: 3 });
    expect(moveCursor(state, "home").cursor.col).toBe(0);
    expect(moveCursor(state, "end").cursor.col).toBe(5);
  });

  it("clamps col in normal mode (can't go past last char)", () => {
    let state = createEditorState("hi");
    // Normal mode: max col is 1 (length - 1)
    expect(moveCursor(state, "end").cursor.col).toBe(1);
  });
});

describe("getContent and saveEditorFile", () => {
  it("round-trips content", () => {
    const state = createEditorState("hello\nworld\nedited");
    expect(getContent(state)).toBe("hello\nworld\nedited");
    const filePath = path.join(tmpDir, "test.md");
    saveEditorFile(state, filePath, "", true);
    expect(fs.readFileSync(filePath, "utf-8")).toBe("hello\nworld\nedited");
  });
});

// ─── Vim mode transitions ───

describe("vim mode transitions", () => {
  it("enters insert mode with i", () => {
    const state = createEditorState("hello");
    const result = enterInsertMode(state);
    expect(result.vimMode).toBe("insert");
  });

  it("enters insert after cursor with a", () => {
    const state = createEditorState("hello");
    const result = enterInsertAfter(state);
    expect(result.vimMode).toBe("insert");
    expect(result.cursor.col).toBe(1); // moved right one
  });

  it("enters insert at line end with A", () => {
    const state = createEditorState("hello");
    const result = enterInsertAtLineEnd(state);
    expect(result.vimMode).toBe("insert");
    expect(result.cursor.col).toBe(5); // at end of "hello"
  });

  it("enters insert at first non-blank with I", () => {
    const state = createEditorState("  hello");
    const result = enterInsertAtLineStart(state);
    expect(result.vimMode).toBe("insert");
    expect(result.cursor.col).toBe(2); // past the spaces
  });

  it("returns to normal mode with Esc, cursor moves left", () => {
    let state = createEditorState("hello");
    state = enterInsertMode(state);
    state = { ...state, cursor: { line: 0, col: 3 } };
    const result = enterNormalMode(state);
    expect(result.vimMode).toBe("normal");
    expect(result.cursor.col).toBe(2); // moved left one
  });

  it("enters visual mode with v", () => {
    const state = createEditorState("hello");
    const result = enterVisualMode(state);
    expect(result.vimMode).toBe("visual");
    expect(result.visualAnchor).toEqual({ line: 0, col: 0 });
  });
});

// ─── Word motions ───

describe("word motions", () => {
  it("w moves to start of next word", () => {
    const state = createEditorState("hello world foo");
    const pos = findNextWordStart(state.lines, { line: 0, col: 0 });
    expect(pos.col).toBe(6); // 'w' in world
  });

  it("w skips punctuation groups", () => {
    const state = createEditorState("foo.bar baz");
    const pos = findNextWordStart(state.lines, { line: 0, col: 0 });
    expect(pos.col).toBe(3); // the '.'
  });

  it("b moves to start of previous word", () => {
    const state = createEditorState("hello world");
    const pos = findPrevWordStart(state.lines, { line: 0, col: 8 });
    expect(pos.col).toBe(6); // 'w' in world
  });

  it("e moves to end of current word", () => {
    const state = createEditorState("hello world");
    const pos = findWordEnd(state.lines, { line: 0, col: 0 });
    expect(pos.col).toBe(4); // 'o' in hello
  });

  it("w wraps to next line", () => {
    const state = createEditorState("hello\nworld");
    const pos = findNextWordStart(state.lines, { line: 0, col: 4 });
    expect(pos).toEqual({ line: 1, col: 0 });
  });

  it("b wraps to previous line", () => {
    const state = createEditorState("hello\nworld");
    const pos = findPrevWordStart(state.lines, { line: 1, col: 0 });
    expect(pos).toEqual({ line: 0, col: 0 }); // start of "hello"
  });
});

// ─── Line operations ───

describe("deleteLines (dd)", () => {
  it("deletes current line", () => {
    const state = createEditorState("aaa\nbbb\nccc");
    const result = deleteLines({ ...state, cursor: { line: 1, col: 0 } }, 1);
    expect(result.lines).toEqual(["aaa", "ccc"]);
    expect(result.register).toEqual(["bbb"]);
    expect(result.cursor.line).toBe(1);
  });

  it("deletes multiple lines with count", () => {
    const state = createEditorState("aaa\nbbb\nccc\nddd");
    const result = deleteLines(state, 2);
    expect(result.lines).toEqual(["ccc", "ddd"]);
    expect(result.register).toEqual(["aaa", "bbb"]);
  });

  it("keeps at least one empty line", () => {
    const state = createEditorState("only");
    const result = deleteLines(state, 1);
    expect(result.lines).toEqual([""]);
  });
});

describe("yankLines (yy)", () => {
  it("yanks current line", () => {
    const state = createEditorState("aaa\nbbb\nccc");
    const result = yankLines({ ...state, cursor: { line: 1, col: 0 } }, 1);
    expect(result.register).toEqual(["bbb"]);
    expect(result.lines).toEqual(["aaa", "bbb", "ccc"]); // unchanged
  });
});

describe("paste (p/P)", () => {
  it("pastes below with p", () => {
    let state = createEditorState("aaa\nccc");
    state = { ...state, register: ["bbb"] };
    const result = pasteBelow(state);
    expect(result.lines).toEqual(["aaa", "bbb", "ccc"]);
    expect(result.cursor.line).toBe(1);
  });

  it("pastes above with P", () => {
    let state = createEditorState("aaa\nccc");
    state = { ...state, register: ["bbb"], cursor: { line: 1, col: 0 } };
    const result = pasteAbove(state);
    expect(result.lines).toEqual(["aaa", "bbb", "ccc"]);
    expect(result.cursor.line).toBe(1);
  });

  it("pastes multiple lines", () => {
    let state = createEditorState("aaa\nddd");
    state = { ...state, register: ["bbb", "ccc"] };
    const result = pasteBelow(state);
    expect(result.lines).toEqual(["aaa", "bbb", "ccc", "ddd"]);
  });
});

describe("openLineBelow (o)", () => {
  it("opens line below and enters insert mode", () => {
    const state = createEditorState("hello");
    const result = openLineBelow(state);
    expect(result.lines).toEqual(["hello", ""]);
    expect(result.cursor).toEqual({ line: 1, col: 0 });
    expect(result.vimMode).toBe("insert");
  });

  it("preserves indentation", () => {
    const state = createEditorState("  hello");
    const result = openLineBelow(state);
    expect(result.lines).toEqual(["  hello", "  "]);
    expect(result.cursor.col).toBe(2);
  });
});

describe("openLineAbove (O)", () => {
  it("opens line above and enters insert mode", () => {
    const state = createEditorState("hello");
    const result = openLineAbove(state);
    expect(result.lines).toEqual(["", "hello"]);
    expect(result.cursor).toEqual({ line: 0, col: 0 });
    expect(result.vimMode).toBe("insert");
  });
});

describe("joinLines (J)", () => {
  it("joins current line with next", () => {
    const state = createEditorState("hello\nworld");
    const result = joinLines(state);
    expect(result.lines).toEqual(["hello world"]);
    expect(result.cursor.col).toBe(5);
  });

  it("trims leading whitespace from joined line", () => {
    const state = createEditorState("hello\n  world");
    const result = joinLines(state);
    expect(result.lines).toEqual(["hello world"]);
  });
});

describe("changeLine (cc/S)", () => {
  it("clears line content preserving indent, enters insert", () => {
    const state = createEditorState("  hello world");
    const result = changeLine(state);
    expect(result.lines).toEqual(["  "]);
    expect(result.cursor.col).toBe(2);
    expect(result.vimMode).toBe("insert");
    expect(result.register).toEqual(["  hello world"]);
  });
});

// ─── Delete/change with motions ───

describe("deleteToEndOfLine (D/d$)", () => {
  it("deletes from cursor to end of line", () => {
    let state = createEditorState("hello world");
    state = { ...state, cursor: { line: 0, col: 5 } };
    const result = deleteToEndOfLine(state);
    expect(result.lines[0]).toBe("hello");
    expect(result.register).toEqual([" world"]);
  });
});

describe("deleteToStartOfLine (d0)", () => {
  it("deletes from cursor to start of line", () => {
    let state = createEditorState("hello world");
    state = { ...state, cursor: { line: 0, col: 6 } };
    const result = deleteToStartOfLine(state);
    expect(result.lines[0]).toBe("world");
    expect(result.cursor.col).toBe(0);
  });
});

describe("changeToEndOfLine (C/c$)", () => {
  it("deletes to end and enters insert mode", () => {
    let state = createEditorState("hello world");
    state = { ...state, cursor: { line: 0, col: 5 } };
    const result = changeToEndOfLine(state);
    expect(result.lines[0]).toBe("hello");
    expect(result.vimMode).toBe("insert");
    expect(result.cursor.col).toBe(5); // at end, ready to type
  });
});

describe("deleteToPosition (d + motion)", () => {
  it("deletes range on same line", () => {
    const state = createEditorState("hello world");
    const result = deleteToPosition(state, { line: 0, col: 6 });
    expect(result.lines[0]).toBe("world");
    expect(result.register).toEqual(["hello "]);
  });

  it("deletes multi-line range", () => {
    const state = createEditorState("aaa\nbbb\nccc");
    const result = deleteToPosition(state, { line: 2, col: 0 });
    expect(result.lines).toEqual(["ccc"]);
  });
});

// ─── Bracket matching ───

describe("findMatchingBracket", () => {
  it("finds matching closing paren", () => {
    const state = createEditorState("foo(bar)");
    const result = findMatchingBracket(state.lines, { line: 0, col: 3 });
    expect(result).toEqual({ line: 0, col: 7 });
  });

  it("finds matching opening paren", () => {
    const state = createEditorState("foo(bar)");
    const result = findMatchingBracket(state.lines, { line: 0, col: 7 });
    expect(result).toEqual({ line: 0, col: 3 });
  });

  it("handles nested brackets", () => {
    const state = createEditorState("((inner))");
    const result = findMatchingBracket(state.lines, { line: 0, col: 0 });
    expect(result).toEqual({ line: 0, col: 8 });
  });

  it("works across lines", () => {
    const state = createEditorState("{\n  hello\n}");
    const result = findMatchingBracket(state.lines, { line: 0, col: 0 });
    expect(result).toEqual({ line: 2, col: 0 });
  });

  it("returns null for non-bracket char", () => {
    const state = createEditorState("hello");
    const result = findMatchingBracket(state.lines, { line: 0, col: 0 });
    expect(result).toBeNull();
  });
});

// ─── Find char on line ───

describe("findCharForward/Backward", () => {
  it("finds char forward", () => {
    const state = createEditorState("hello world");
    const result = findCharForward(state.lines, { line: 0, col: 0 }, "o");
    expect(result).toEqual({ line: 0, col: 4 });
  });

  it("finds char backward", () => {
    const state = createEditorState("hello world");
    const result = findCharBackward(state.lines, { line: 0, col: 10 }, "o");
    expect(result).toEqual({ line: 0, col: 7 });
  });

  it("returns null if char not found", () => {
    const state = createEditorState("hello");
    expect(findCharForward(state.lines, { line: 0, col: 0 }, "z")).toBeNull();
    expect(findCharBackward(state.lines, { line: 0, col: 4 }, "z")).toBeNull();
  });
});

// ─── Visual mode ───

describe("visual mode operations", () => {
  it("deletes visual selection", () => {
    let state = createEditorState("hello world");
    state = enterVisualMode(state); // anchor at 0,0
    state = { ...state, cursor: { line: 0, col: 5 } }; // select "hello "
    const result = deleteVisualSelection(state);
    expect(result.lines[0]).toBe("world");
    expect(result.vimMode).toBe("normal");
  });

  it("changes visual selection", () => {
    let state = createEditorState("hello world");
    state = enterVisualMode(state);
    state = { ...state, cursor: { line: 0, col: 5 } };
    const result = changeVisualSelection(state);
    expect(result.lines[0]).toBe("world");
    expect(result.vimMode).toBe("insert");
  });

  it("yanks visual selection", () => {
    let state = createEditorState("hello world");
    state = enterVisualMode(state);
    state = { ...state, cursor: { line: 0, col: 4 } };
    const result = yankVisualSelection(state);
    expect(result.register).toEqual(["hello"]);
    expect(result.vimMode).toBe("normal");
    expect(result.lines[0]).toBe("hello world"); // unchanged
  });
});

// ─── Undo / Redo ───

describe("undo / redo", () => {
  it("undo restores previous state after delete", () => {
    let state = createEditorState("hello world");
    state = pushUndo(state);
    state = deleteLines(state, 1);
    expect(state.lines).toEqual([""]);
    state = undo(state);
    expect(state.lines).toEqual(["hello world"]);
    expect(state.cursor).toEqual({ line: 0, col: 0 });
  });

  it("redo restores after undo", () => {
    let state = createEditorState("hello world");
    state = pushUndo(state);
    state = deleteLines(state, 1);
    expect(state.lines).toEqual([""]);
    state = undo(state);
    expect(state.lines).toEqual(["hello world"]);
    state = redo(state);
    expect(state.lines).toEqual([""]);
  });

  it("undo on empty stack shows message", () => {
    let state = createEditorState("hello");
    state = undo(state);
    expect(state.statusMsg).toBe("Already at oldest change");
    expect(state.lines).toEqual(["hello"]);
  });

  it("redo on empty stack shows message", () => {
    let state = createEditorState("hello");
    state = redo(state);
    expect(state.statusMsg).toBe("Already at newest change");
    expect(state.lines).toEqual(["hello"]);
  });

  it("new change clears redo stack", () => {
    let state = createEditorState("line1\nline2\nline3");
    state = pushUndo(state);
    state = deleteLines(state, 1);
    state = undo(state);
    // Now make a new change — redo should be cleared
    state = pushUndo(state);
    state = deleteLines(state, 1);
    state = redo(state);
    expect(state.statusMsg).toBe("Already at newest change");
  });

  it("multiple undo levels work", () => {
    let state = createEditorState("aaa\nbbb\nccc");
    // Delete line 1
    state = pushUndo(state);
    state = deleteLines(state, 1);
    expect(state.lines).toEqual(["bbb", "ccc"]);
    // Delete line 2
    state = pushUndo(state);
    state = deleteLines(state, 1);
    expect(state.lines).toEqual(["ccc"]);
    // Undo twice
    state = undo(state);
    expect(state.lines).toEqual(["bbb", "ccc"]);
    state = undo(state);
    expect(state.lines).toEqual(["aaa", "bbb", "ccc"]);
  });

  it("undo after insert mode restores pre-insert state", () => {
    let state = createEditorState("hello");
    // Move cursor to end, then push undo before entering insert at end (like App.tsx does with A)
    state = pushUndo(state);
    state = enterInsertAtLineEnd(state);
    state = insertChar(state, " world");
    state = enterNormalMode(state);
    expect(getContent(state)).toBe("hello world");
    state = undo(state);
    expect(getContent(state)).toBe("hello");
  });

  it("undo sets mode to normal", () => {
    let state = createEditorState("hello");
    state = pushUndo(state);
    state = enterInsertMode(state);
    state = insertChar(state, "x");
    // Undo from insert mode
    state = undo(state);
    expect(state.vimMode).toBe("normal");
  });
});
