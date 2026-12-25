import { describe, it, expect } from "vitest";
import { diffLines, diffStat, foldContext } from "../src/lib/diff.js";

const show = (a: string, b: string) =>
  diffLines(a, b).map((l) => ({ add: "+", del: "-", same: " " })[l.kind] + l.text);

describe("diffLines", () => {
  it("shows a replaced line between unchanged ones", () => {
    expect(show("a\nb\nc", "a\nX\nc")).toEqual([" a", "-b", "+X", " c"]);
  });
  it("keeps common lines when blocks shift", () => {
    expect(show("a\nb\nc\nd", "b\nc\nnew\nd")).toEqual(["-a", " b", " c", "+new", " d"]);
  });
  it("treats an empty original as all additions", () => {
    expect(show("", "a\nb")).toEqual(["+a", "+b"]);
  });
  it("reproduces both sides exactly", () => {
    const a = "one\ntwo\n\nthree\nfour\ntwo\n";
    const b = "two\none\n\nfour\nfive\ntwo\n\n";
    const lines = diffLines(a, b);
    expect(lines.filter((l) => l.kind !== "add").map((l) => l.text).join("\n")).toBe(a);
    expect(lines.filter((l) => l.kind !== "del").map((l) => l.text).join("\n")).toBe(b);
  });
  it("handles very large rewrites without hanging", () => {
    const a = Array.from({ length: 20000 }, (_, i) => `a${i}`).join("\n");
    expect(diffStat(a, a.replaceAll("a", "b"))).toEqual({ added: 20000, removed: 20000 });
  });
});

describe("foldContext", () => {
  it("collapses unchanged runs away from changes", () => {
    const a = Array.from({ length: 20 }, (_, i) => `l${i}`).join("\n");
    const rows = foldContext(diffLines(a, a.replace("l10", "X")), 2);
    expect(rows[0]).toEqual({ kind: "gap", text: "8 unchanged lines" });
    expect(rows).toHaveLength(8); // gap, 2 before, del, add, 2 after, gap
  });
});
