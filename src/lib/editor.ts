/**
 * Text buffer with vim-style editing.
 *
 * Supports normal mode (motions, operators), insert mode (typing),
 * and visual mode (selection). Operator-pending for d/c/y + motion.
 */

import * as fs from "node:fs";
import { parseFrontmatter } from "./frontmatter.js";

// ─── Types ───

export interface CursorPosition {
  line: number;   // 0-based line index
  col: number;    // 0-based column index
}

export type VimMode = "normal" | "insert" | "visual";

export interface UndoEntry {
  lines: string[];
  cursor: CursorPosition;
}

export interface EditorState {
  lines: string[];
  cursor: CursorPosition;
  dirty: boolean;
  vimMode: VimMode;
  /** Pending operator: d, c, y — waits for a motion. r — waits for a char. */
  pendingOp: "d" | "c" | "y" | "r" | null;
  /** Count prefix: e.g. 3 in 3dd */
  count: number;
  /** Yank register (single register for simplicity) */
  register: string[];
  /** Visual mode anchor (where selection started) */
  visualAnchor: CursorPosition | null;
  /** Status message shown briefly in footer */
  statusMsg: string;
  /** Undo stack */
  undoStack: UndoEntry[];
  /** Redo stack */
  redoStack: UndoEntry[];
  /** Last repeatable command for . (dot) */
  lastCommand: RepeatableCommand | null;
}

/** A repeatable command captures a function that can replay the operation. */
export interface RepeatableCommand {
  /** Replay function: takes state, returns new state (with pushUndo already included) */
  apply: (state: EditorState) => EditorState;
  /** Text typed during insert mode session following the command */
  insertedText?: string;
}

// ─── Construction ───

export function createEditorState(content: string): EditorState {
  const lines = content.split("\n");
  if (lines.length === 0) lines.push("");
  return {
    lines,
    cursor: { line: 0, col: 0 },
    dirty: false,
    vimMode: "normal",
    pendingOp: null,
    count: 0,
    register: [],
    visualAnchor: null,
    statusMsg: "",
    undoStack: [],
    redoStack: [],
    lastCommand: null,
  };
}

// ─── Undo/Redo ───

/** Snapshot the current buffer state for undo. Call before a mutating operation. */
export function pushUndo(state: EditorState): EditorState {
  const entry: UndoEntry = {
    lines: [...state.lines],
    cursor: { ...state.cursor },
  };
  return {
    ...state,
    undoStack: [...state.undoStack, entry],
    redoStack: [], // clear redo on new change
  };
}

/** Undo: restore the last snapshot, push current state to redo. */
export function undo(state: EditorState): EditorState {
  if (state.undoStack.length === 0) {
    return { ...state, statusMsg: "Already at oldest change" };
  }
  const stack = [...state.undoStack];
  const entry = stack.pop()!;
  const redoEntry: UndoEntry = {
    lines: [...state.lines],
    cursor: { ...state.cursor },
  };
  return {
    ...state,
    lines: entry.lines,
    cursor: entry.cursor,
    undoStack: stack,
    redoStack: [...state.redoStack, redoEntry],
    vimMode: "normal",
    pendingOp: null,
    count: 0,
    visualAnchor: null,
    dirty: stack.length > 0, // dirty if there are still undo entries
    statusMsg: "",
  };
}

/** Redo: restore the last redo snapshot, push current state to undo. */
export function redo(state: EditorState): EditorState {
  if (state.redoStack.length === 0) {
    return { ...state, statusMsg: "Already at newest change" };
  }
  const stack = [...state.redoStack];
  const entry = stack.pop()!;
  const undoEntry: UndoEntry = {
    lines: [...state.lines],
    cursor: { ...state.cursor },
  };
  return {
    ...state,
    lines: entry.lines,
    cursor: entry.cursor,
    undoStack: [...state.undoStack, undoEntry],
    redoStack: stack,
    vimMode: "normal",
    pendingOp: null,
    count: 0,
    visualAnchor: null,
    dirty: true,
    statusMsg: "",
  };
}

// ─── Helpers ───

function clampCol(lines: string[], line: number, col: number, normalMode: boolean): number {
  const lineLen = (lines[line] ?? "").length;
  // In normal mode cursor can't go past last char (stops at length - 1)
  // In insert mode cursor can be at length (after last char)
  const max = normalMode ? Math.max(0, lineLen - 1) : lineLen;
  return Math.min(Math.max(0, col), max);
}

function lastCol(lines: string[], line: number): number {
  return Math.max(0, (lines[line] ?? "").length - 1);
}

/** First non-whitespace column on a line */
function firstNonBlank(line: string): number {
  const match = line.match(/\S/);
  return match ? match.index! : 0;
}

// ─── Word boundary helpers ───

function isWordChar(ch: string): boolean {
  return /\w/.test(ch);
}

function isWhitespace(ch: string): boolean {
  return /\s/.test(ch);
}

/** Find the start of the next word (vim 'w' motion) */
export function findNextWordStart(lines: string[], cursor: CursorPosition): CursorPosition {
  let { line, col } = cursor;
  const text = lines[line] ?? "";

  if (col >= text.length && line < lines.length - 1) {
    // At end of line, jump to next line
    line++;
    const nextLine = lines[line] ?? "";
    const nb = nextLine.match(/\S/);
    return { line, col: nb ? nb.index! : 0 };
  }

  // Skip current word/punctuation class
  const startCh = text[col] ?? "";
  if (isWordChar(startCh)) {
    while (col < text.length && isWordChar(text[col]!)) col++;
  } else if (!isWhitespace(startCh)) {
    while (col < text.length && !isWordChar(text[col]!) && !isWhitespace(text[col]!)) col++;
  }
  // Skip whitespace
  while (col < text.length && isWhitespace(text[col]!)) col++;

  if (col >= text.length && line < lines.length - 1) {
    line++;
    const nextLine = lines[line] ?? "";
    const nb = nextLine.match(/\S/);
    return { line, col: nb ? nb.index! : 0 };
  }
  return { line, col: Math.min(col, (lines[line] ?? "").length) };
}

/** Find end of current word (vim 'e' motion) */
export function findWordEnd(lines: string[], cursor: CursorPosition): CursorPosition {
  let { line, col } = cursor;
  const text = lines[line] ?? "";

  // Move at least one character forward
  col++;
  if (col >= text.length && line < lines.length - 1) {
    line++;
    col = 0;
    const nextLine = lines[line] ?? "";
    // Skip leading whitespace
    while (col < nextLine.length && isWhitespace(nextLine[col]!)) col++;
  }

  const curLine = lines[line] ?? "";
  // Skip whitespace
  while (col < curLine.length && isWhitespace(curLine[col]!)) col++;
  // Move to end of word
  const ch = curLine[col] ?? "";
  if (isWordChar(ch)) {
    while (col < curLine.length - 1 && isWordChar(curLine[col + 1]!)) col++;
  } else if (!isWhitespace(ch)) {
    while (col < curLine.length - 1 && !isWordChar(curLine[col + 1]!) && !isWhitespace(curLine[col + 1]!)) col++;
  }

  return { line, col: Math.min(col, Math.max(0, (lines[line] ?? "").length - 1)) };
}

/** Find start of previous word (vim 'b' motion) */
export function findPrevWordStart(lines: string[], cursor: CursorPosition): CursorPosition {
  let { line, col } = cursor;

  // Move back one character
  col--;
  if (col < 0) {
    if (line > 0) {
      line--;
      col = (lines[line] ?? "").length - 1;
    } else {
      return { line: 0, col: 0 };
    }
  }

  const text = lines[line] ?? "";
  // Skip whitespace backwards
  while (col > 0 && isWhitespace(text[col]!)) col--;
  // Skip to start of word
  const ch = text[col] ?? "";
  if (isWordChar(ch)) {
    while (col > 0 && isWordChar(text[col - 1]!)) col--;
  } else if (!isWhitespace(ch)) {
    while (col > 0 && !isWordChar(text[col - 1]!) && !isWhitespace(text[col - 1]!)) col--;
  }

  return { line, col: Math.max(0, col) };
}

/** Find matching bracket: (), {}, [] */
export function findMatchingBracket(lines: string[], cursor: CursorPosition): CursorPosition | null {
  const line = lines[cursor.line] ?? "";
  const ch = line[cursor.col];
  if (!ch) return null;

  const pairs: Record<string, { match: string; dir: 1 | -1 }> = {
    "(": { match: ")", dir: 1 },
    ")": { match: "(", dir: -1 },
    "[": { match: "]", dir: 1 },
    "]": { match: "[", dir: -1 },
    "{": { match: "}", dir: 1 },
    "}": { match: "{", dir: -1 },
  };

  const pair = pairs[ch];
  if (!pair) return null;

  let depth = 1;
  let l = cursor.line;
  let c = cursor.col + pair.dir;

  while (l >= 0 && l < lines.length) {
    const curLine = lines[l] ?? "";
    while (c >= 0 && c < curLine.length) {
      if (curLine[c] === ch) depth++;
      else if (curLine[c] === pair.match) depth--;
      if (depth === 0) return { line: l, col: c };
      c += pair.dir;
    }
    l += pair.dir;
    if (l >= 0 && l < lines.length) {
      c = pair.dir === 1 ? 0 : (lines[l] ?? "").length - 1;
    }
  }

  return null;
}

/** Find next occurrence of char on current line (f motion) */
export function findCharForward(lines: string[], cursor: CursorPosition, char: string): CursorPosition | null {
  const line = lines[cursor.line] ?? "";
  const idx = line.indexOf(char, cursor.col + 1);
  if (idx === -1) return null;
  return { line: cursor.line, col: idx };
}

/** Find previous occurrence of char on current line (F motion) */
export function findCharBackward(lines: string[], cursor: CursorPosition, char: string): CursorPosition | null {
  const line = lines[cursor.line] ?? "";
  const idx = line.lastIndexOf(char, cursor.col - 1);
  if (idx === -1) return null;
  return { line: cursor.line, col: idx };
}

// ─── Basic operations (preserved API) ───

export function insertChar(state: EditorState, char: string): EditorState {
  const { lines, cursor } = state;
  const line = lines[cursor.line] ?? "";
  const newLine = line.slice(0, cursor.col) + char + line.slice(cursor.col);
  const newLines = [...lines];
  newLines[cursor.line] = newLine;
  return {
    ...state,
    lines: newLines,
    cursor: { line: cursor.line, col: cursor.col + char.length },
    dirty: true,
  };
}

export function insertNewline(state: EditorState): EditorState {
  const { lines, cursor } = state;
  const line = lines[cursor.line] ?? "";
  const before = line.slice(0, cursor.col);
  const after = line.slice(cursor.col);

  // Auto-indent: carry over leading whitespace
  const indent = before.match(/^(\s*)/)?.[1] ?? "";
  const newLines = [...lines];
  newLines.splice(cursor.line, 1, before, indent + after);
  return {
    ...state,
    lines: newLines,
    cursor: { line: cursor.line + 1, col: indent.length },
    dirty: true,
  };
}

export function deleteBack(state: EditorState): EditorState {
  const { lines, cursor } = state;

  if (cursor.col > 0) {
    const line = lines[cursor.line] ?? "";
    const newLine = line.slice(0, cursor.col - 1) + line.slice(cursor.col);
    const newLines = [...lines];
    newLines[cursor.line] = newLine;
    return {
      ...state,
      lines: newLines,
      cursor: { line: cursor.line, col: cursor.col - 1 },
      dirty: true,
    };
  }

  if (cursor.line > 0) {
    const prevLine = lines[cursor.line - 1] ?? "";
    const currentLine = lines[cursor.line] ?? "";
    const newLines = [...lines];
    newLines.splice(cursor.line - 1, 2, prevLine + currentLine);
    return {
      ...state,
      lines: newLines,
      cursor: { line: cursor.line - 1, col: prevLine.length },
      dirty: true,
    };
  }

  return state;
}

export function deleteForward(state: EditorState): EditorState {
  const { lines, cursor } = state;
  const line = lines[cursor.line] ?? "";

  if (cursor.col < line.length) {
    const newLine = line.slice(0, cursor.col) + line.slice(cursor.col + 1);
    const newLines = [...lines];
    newLines[cursor.line] = newLine;
    return { ...state, lines: newLines, dirty: true };
  }

  if (cursor.line < lines.length - 1) {
    const nextLine = lines[cursor.line + 1] ?? "";
    const newLines = [...lines];
    newLines.splice(cursor.line, 2, line + nextLine);
    return { ...state, lines: newLines, dirty: true };
  }

  return state;
}

export function moveCursor(
  state: EditorState,
  direction: "up" | "down" | "left" | "right" | "home" | "end",
): EditorState {
  const { lines, cursor, vimMode } = state;
  const isNormal = vimMode === "normal";
  let { line, col } = cursor;

  switch (direction) {
    case "up":
      if (line > 0) {
        line--;
        col = clampCol(lines, line, col, isNormal);
      }
      break;
    case "down":
      if (line < lines.length - 1) {
        line++;
        col = clampCol(lines, line, col, isNormal);
      }
      break;
    case "left":
      if (col > 0) {
        col--;
      } else if (line > 0 && !isNormal) {
        line--;
        col = (lines[line] ?? "").length;
      }
      break;
    case "right": {
      const maxR = isNormal ? lastCol(lines, line) : (lines[line] ?? "").length;
      if (col < maxR) {
        col++;
      } else if (line < lines.length - 1 && !isNormal) {
        line++;
        col = 0;
      }
      break;
    }
    case "home":
      col = 0;
      break;
    case "end":
      col = isNormal ? lastCol(lines, line) : (lines[line] ?? "").length;
      break;
  }

  return { ...state, cursor: { line, col } };
}

// ─── Vim line operations ───

/** Delete N lines starting from cursor line (dd). Returns yanked lines. */
export function deleteLines(state: EditorState, count: number): EditorState {
  const { lines, cursor } = state;
  const start = cursor.line;
  const end = Math.min(start + count, lines.length);
  const yanked = lines.slice(start, end);
  const newLines = [...lines];
  newLines.splice(start, end - start);
  if (newLines.length === 0) newLines.push("");
  const newLine = Math.min(start, newLines.length - 1);
  const col = firstNonBlank(newLines[newLine] ?? "");
  return {
    ...state,
    lines: newLines,
    cursor: { line: newLine, col },
    dirty: true,
    register: yanked,
    pendingOp: null,
    count: 0,
    statusMsg: count > 1 ? `${count} lines deleted` : "",
  };
}

/** Yank N lines (yy). */
export function yankLines(state: EditorState, count: number): EditorState {
  const { lines, cursor } = state;
  const start = cursor.line;
  const end = Math.min(start + count, lines.length);
  const yanked = lines.slice(start, end);
  return {
    ...state,
    register: yanked,
    pendingOp: null,
    count: 0,
    statusMsg: `${yanked.length} line${yanked.length > 1 ? "s" : ""} yanked`,
  };
}

/** Paste register below current line (p). */
export function pasteBelow(state: EditorState): EditorState {
  const { lines, cursor, register } = state;
  if (register.length === 0) return state;
  const newLines = [...lines];
  newLines.splice(cursor.line + 1, 0, ...register);
  return {
    ...state,
    lines: newLines,
    cursor: { line: cursor.line + 1, col: firstNonBlank(register[0] ?? "") },
    dirty: true,
    statusMsg: "",
  };
}

/** Paste register above current line (P). */
export function pasteAbove(state: EditorState): EditorState {
  const { lines, cursor, register } = state;
  if (register.length === 0) return state;
  const newLines = [...lines];
  newLines.splice(cursor.line, 0, ...register);
  return {
    ...state,
    lines: newLines,
    cursor: { line: cursor.line, col: firstNonBlank(register[0] ?? "") },
    dirty: true,
    statusMsg: "",
  };
}

/** Open new line below (o) — switches to insert mode. */
export function openLineBelow(state: EditorState): EditorState {
  const { lines, cursor } = state;
  const currentLine = lines[cursor.line] ?? "";
  const indent = currentLine.match(/^(\s*)/)?.[1] ?? "";
  const newLines = [...lines];
  newLines.splice(cursor.line + 1, 0, indent);
  return {
    ...state,
    lines: newLines,
    cursor: { line: cursor.line + 1, col: indent.length },
    vimMode: "insert",
    dirty: true,
    pendingOp: null,
    count: 0,
    statusMsg: "",
  };
}

/** Open new line above (O) — switches to insert mode. */
export function openLineAbove(state: EditorState): EditorState {
  const { lines, cursor } = state;
  const currentLine = lines[cursor.line] ?? "";
  const indent = currentLine.match(/^(\s*)/)?.[1] ?? "";
  const newLines = [...lines];
  newLines.splice(cursor.line, 0, indent);
  return {
    ...state,
    lines: newLines,
    cursor: { line: cursor.line, col: indent.length },
    vimMode: "insert",
    dirty: true,
    pendingOp: null,
    count: 0,
    statusMsg: "",
  };
}

/** Join current line with next line (J). */
export function joinLines(state: EditorState): EditorState {
  const { lines, cursor } = state;
  if (cursor.line >= lines.length - 1) return state;
  const current = lines[cursor.line] ?? "";
  const next = (lines[cursor.line + 1] ?? "").trimStart();
  const joinCol = current.length;
  const joined = next ? current + " " + next : current;
  const newLines = [...lines];
  newLines.splice(cursor.line, 2, joined);
  return {
    ...state,
    lines: newLines,
    cursor: { line: cursor.line, col: joinCol },
    dirty: true,
    statusMsg: "",
  };
}

/** Change entire line (cc/S) — clears line, enters insert, preserving indent. */
export function changeLine(state: EditorState): EditorState {
  const { lines, cursor } = state;
  const line = lines[cursor.line] ?? "";
  const indent = line.match(/^(\s*)/)?.[1] ?? "";
  const newLines = [...lines];
  newLines[cursor.line] = indent;
  return {
    ...state,
    lines: newLines,
    cursor: { line: cursor.line, col: indent.length },
    register: [line],
    vimMode: "insert",
    dirty: true,
    pendingOp: null,
    count: 0,
    statusMsg: "",
  };
}

// ─── Vim deletion with motions ───

/** Delete from cursor to a target position (d + motion). */
export function deleteToPosition(state: EditorState, target: CursorPosition): EditorState {
  const { lines, cursor } = state;
  // Determine range
  let startLine = cursor.line;
  let startCol = cursor.col;
  let endLine = target.line;
  let endCol = target.col;

  // Normalize so start <= end
  if (startLine > endLine || (startLine === endLine && startCol > endCol)) {
    [startLine, startCol, endLine, endCol] = [endLine, endCol, startLine, startCol];
  }

  if (startLine === endLine) {
    // Same line — delete from startCol to endCol
    const line = lines[startLine] ?? "";
    const yanked = line.slice(startCol, endCol);
    const newLine = line.slice(0, startCol) + line.slice(endCol);
    const newLines = [...lines];
    newLines[startLine] = newLine;
    return {
      ...state,
      lines: newLines,
      cursor: { line: startLine, col: clampCol(newLines, startLine, startCol, true) },
      register: [yanked],
      dirty: true,
      pendingOp: null,
      count: 0,
      statusMsg: "",
    };
  }

  // Multi-line deletion
  const firstLine = lines[startLine] ?? "";
  const lastLine = lines[endLine] ?? "";
  const yanked = [
    firstLine.slice(startCol),
    ...lines.slice(startLine + 1, endLine),
    lastLine.slice(0, endCol),
  ];
  const merged = firstLine.slice(0, startCol) + lastLine.slice(endCol);
  const newLines = [...lines];
  newLines.splice(startLine, endLine - startLine + 1, merged);
  if (newLines.length === 0) newLines.push("");
  return {
    ...state,
    lines: newLines,
    cursor: { line: startLine, col: clampCol(newLines, startLine, startCol, true) },
    register: yanked,
    dirty: true,
    pendingOp: null,
    count: 0,
    statusMsg: "",
  };
}

/** Delete to end of line (D or d$) */
export function deleteToEndOfLine(state: EditorState): EditorState {
  const { lines, cursor } = state;
  const line = lines[cursor.line] ?? "";
  const yanked = line.slice(cursor.col);
  const newLine = line.slice(0, cursor.col);
  const newLines = [...lines];
  newLines[cursor.line] = newLine;
  return {
    ...state,
    lines: newLines,
    cursor: { line: cursor.line, col: Math.max(0, cursor.col - 1) },
    register: [yanked],
    dirty: true,
    pendingOp: null,
    count: 0,
    statusMsg: "",
  };
}

/** Delete to start of line (d0) */
export function deleteToStartOfLine(state: EditorState): EditorState {
  const { lines, cursor } = state;
  const line = lines[cursor.line] ?? "";
  const yanked = line.slice(0, cursor.col);
  const newLine = line.slice(cursor.col);
  const newLines = [...lines];
  newLines[cursor.line] = newLine;
  return {
    ...state,
    lines: newLines,
    cursor: { line: cursor.line, col: 0 },
    register: [yanked],
    dirty: true,
    pendingOp: null,
    count: 0,
    statusMsg: "",
  };
}

// ─── Change operations (delete + enter insert) ───

/** Change from cursor to target position (c + motion). */
export function changeToPosition(state: EditorState, target: CursorPosition): EditorState {
  const deleted = deleteToPosition(state, target);
  return { ...deleted, vimMode: "insert" };
}

/** Change to end of line (C or c$). */
export function changeToEndOfLine(state: EditorState): EditorState {
  const deleted = deleteToEndOfLine(state);
  // Place cursor at end of remaining text, in insert mode
  const line = deleted.lines[deleted.cursor.line] ?? "";
  return {
    ...deleted,
    cursor: { line: deleted.cursor.line, col: line.length },
    vimMode: "insert",
  };
}

// ─── Visual mode ───

/** Get the sorted selection range from visual anchor to cursor. */
export function getVisualRange(state: EditorState): { start: CursorPosition; end: CursorPosition } | null {
  if (!state.visualAnchor) return null;
  const a = state.visualAnchor;
  const b = state.cursor;
  if (a.line < b.line || (a.line === b.line && a.col <= b.col)) {
    return { start: a, end: { line: b.line, col: b.col + 1 } };
  }
  return { start: b, end: { line: a.line, col: a.col + 1 } };
}

/** Delete visual selection. */
export function deleteVisualSelection(state: EditorState): EditorState {
  const range = getVisualRange(state);
  if (!range) return { ...state, vimMode: "normal", visualAnchor: null };
  // Move cursor to start of range so deleteToPosition deletes from start→end
  const withCursorAtStart = { ...state, cursor: range.start };
  const result = deleteToPosition(withCursorAtStart, range.end);
  return {
    ...result,
    cursor: { line: range.start.line, col: clampCol(result.lines, range.start.line, range.start.col, true) },
    vimMode: "normal",
    visualAnchor: null,
  };
}

/** Change visual selection (delete + insert mode). */
export function changeVisualSelection(state: EditorState): EditorState {
  const range = getVisualRange(state);
  if (!range) return { ...state, vimMode: "normal", visualAnchor: null };
  const withCursorAtStart = { ...state, cursor: range.start };
  const result = deleteToPosition(withCursorAtStart, range.end);
  return {
    ...result,
    cursor: { line: range.start.line, col: range.start.col },
    vimMode: "insert",
    visualAnchor: null,
  };
}

/** Yank visual selection. */
export function yankVisualSelection(state: EditorState): EditorState {
  const range = getVisualRange(state);
  if (!range) return { ...state, vimMode: "normal", visualAnchor: null };
  const { start, end } = range;
  const { lines } = state;

  let yanked: string[];
  if (start.line === end.line) {
    yanked = [(lines[start.line] ?? "").slice(start.col, end.col)];
  } else {
    yanked = [
      (lines[start.line] ?? "").slice(start.col),
      ...lines.slice(start.line + 1, end.line),
      (lines[end.line] ?? "").slice(0, end.col),
    ];
  }

  return {
    ...state,
    register: yanked,
    vimMode: "normal",
    visualAnchor: null,
    statusMsg: "yanked",
  };
}

// ─── Mode transitions ───

export function enterInsertMode(state: EditorState): EditorState {
  return { ...state, vimMode: "insert", pendingOp: null, count: 0, statusMsg: "" };
}

export function enterInsertAfter(state: EditorState): EditorState {
  const { lines, cursor } = state;
  const lineLen = (lines[cursor.line] ?? "").length;
  return {
    ...state,
    vimMode: "insert",
    cursor: { line: cursor.line, col: Math.min(cursor.col + 1, lineLen) },
    pendingOp: null,
    count: 0,
    statusMsg: "",
  };
}

export function enterInsertAtLineEnd(state: EditorState): EditorState {
  const { lines, cursor } = state;
  return {
    ...state,
    vimMode: "insert",
    cursor: { line: cursor.line, col: (lines[cursor.line] ?? "").length },
    pendingOp: null,
    count: 0,
    statusMsg: "",
  };
}

export function enterInsertAtLineStart(state: EditorState): EditorState {
  const { lines, cursor } = state;
  return {
    ...state,
    vimMode: "insert",
    cursor: { line: cursor.line, col: firstNonBlank(lines[cursor.line] ?? "") },
    pendingOp: null,
    count: 0,
    statusMsg: "",
  };
}

export function enterNormalMode(state: EditorState): EditorState {
  const { lines, cursor } = state;
  // In normal mode, clamp cursor to valid range (can't be past last char)
  const col = clampCol(lines, cursor.line, cursor.col > 0 ? cursor.col - 1 : 0, true);
  return {
    ...state,
    vimMode: "normal",
    cursor: { line: cursor.line, col },
    pendingOp: null,
    count: 0,
    visualAnchor: null,
    statusMsg: "",
  };
}

export function enterVisualMode(state: EditorState): EditorState {
  return {
    ...state,
    vimMode: "visual",
    visualAnchor: { ...state.cursor },
    pendingOp: null,
    count: 0,
    statusMsg: "",
  };
}

// ─── Utility ───

export function getContent(state: EditorState): string {
  return state.lines.join("\n");
}

/**
 * Open a file for editing. The editor works on the raw file, frontmatter
 * included; `baseline` is what was on disk, for detecting outside changes.
 */
export function openEditorFile(filePath: string): { state: EditorState; baseline: string } {
  const baseline = fs.readFileSync(filePath, "utf-8");
  const state = createEditorState(baseline);
  let line = 0;
  try {
    line = parseFrontmatter(baseline).bodyLine;
  } catch {
    // Invalid frontmatter: start at the top so it can be fixed
  }
  return {
    state: { ...state, cursor: { line: Math.min(line, state.lines.length - 1), col: 0 } },
    baseline,
  };
}

export type SaveResult = { status: "saved"; baseline: string } | { status: "conflict" };

/** Save, unless the file no longer matches `baseline` (and `force` is off). */
export function saveEditorFile(
  state: EditorState,
  filePath: string,
  baseline: string,
  force = false,
): SaveResult {
  if (!force) {
    const onDisk = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf-8") : null;
    if (onDisk !== baseline) return { status: "conflict" };
  }
  const content = getContent(state);
  fs.writeFileSync(filePath, content, "utf-8");
  return { status: "saved", baseline: content };
}
