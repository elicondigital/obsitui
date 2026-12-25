import { describe, it, expect } from "vitest";
import { cellWidth, printable, wrapCells } from "../src/lib/text.js";

describe("wrapCells", () => {
  it("wraps at spaces and loses nothing", () => {
    const text = "the quick brown fox jumps over";
    const rows = wrapCells(text, 10);
    expect(rows.every((r) => cellWidth(r) <= 10)).toBe(true);
    expect(rows.join("")).toBe(text);
  });
  it("breaks words longer than the width", () => {
    expect(wrapCells("abcdefghij", 4)).toEqual(["abcd", "efgh", "ij"]);
  });
  it("counts wide characters as two cells", () => {
    expect(wrapCells("日本語テキスト", 6)).toEqual(["日本語", "テキス", "ト"]);
  });
  it("keeps an empty line as one row", () => {
    expect(wrapCells("", 5)).toEqual([""]);
  });
});

describe("printable", () => {
  it("makes control characters visible instead of sending them to the terminal", () => {
    expect(printable("a\x1b[2Jb\r")).toBe("a␛[2Jb␍");
    expect(printable("a\tb")).toBe("a    b");
  });
  it("shows characters that would hide or reorder text", () => {
    expect(printable("a\u202Eb\u200Bc")).toBe("a<U+202E>b<U+200B>c");
  });
});
