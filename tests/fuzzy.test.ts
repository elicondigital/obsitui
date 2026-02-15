import { describe, it, expect } from "vitest";
import { fuzzyScore, fuzzySearch } from "../src/lib/fuzzy.js";

describe("fuzzyScore", () => {
  it("returns match for exact string", () => {
    const result = fuzzyScore("hello", "hello");
    expect(result).not.toBeNull();
    expect(result!.matches).toEqual([0, 1, 2, 3, 4]);
  });

  it("returns null for non-matching strings", () => {
    expect(fuzzyScore("xyz", "hello")).toBeNull();
  });

  it("matches subsequences", () => {
    const result = fuzzyScore("hlo", "hello");
    expect(result).not.toBeNull();
    expect(result!.matches).toHaveLength(3);
  });

  it("is case-insensitive", () => {
    const result = fuzzyScore("hello", "HELLO");
    expect(result).not.toBeNull();
  });

  it("gives bonus for exact case match", () => {
    const lower = fuzzyScore("Hello", "Hello");
    const upper = fuzzyScore("Hello", "HELLO");
    expect(lower).not.toBeNull();
    expect(upper).not.toBeNull();
    // Exact case should score higher
    expect(lower!.score).toBeGreaterThan(upper!.score);
  });

  it("gives bonus for word boundary matches", () => {
    const boundary = fuzzyScore("fn", "file-name");
    const middle = fuzzyScore("fn", "afname");
    expect(boundary).not.toBeNull();
    expect(middle).not.toBeNull();
    expect(boundary!.score).toBeGreaterThan(middle!.score);
  });

  it("gives bonus for consecutive matches", () => {
    const consecutive = fuzzyScore("hel", "hello");
    const scattered = fuzzyScore("hlo", "hello");
    expect(consecutive).not.toBeNull();
    expect(scattered).not.toBeNull();
    expect(consecutive!.score).toBeGreaterThan(scattered!.score);
  });

  it("returns empty matches for empty query", () => {
    const result = fuzzyScore("", "hello");
    expect(result).toEqual({ score: 0, matches: [] });
  });

  it("returns null when query is longer than target", () => {
    expect(fuzzyScore("longquery", "short")).toBeNull();
  });

  it("handles start-of-string bonus", () => {
    const start = fuzzyScore("h", "hello");
    expect(start).not.toBeNull();
    expect(start!.score).toBeGreaterThan(0);
  });
});

describe("fuzzySearch", () => {
  const items = [
    { name: "README" },
    { name: "package.json" },
    { name: "daily-notes" },
    { name: "my-todo-list" },
    { name: "architecture" },
  ];

  it("returns all items for empty query", () => {
    const results = fuzzySearch("", items, (i) => i.name);
    expect(results).toHaveLength(5);
  });

  it("filters to matching items", () => {
    const results = fuzzySearch("pkg", items, (i) => i.name);
    // Should match "package.json"
    expect(results.length).toBeGreaterThanOrEqual(1);
    expect(results[0]!.item.name).toBe("package.json");
  });

  it("sorts by score descending", () => {
    const results = fuzzySearch("d", items, (i) => i.name);
    for (let i = 1; i < results.length; i++) {
      expect(results[i - 1]!.score).toBeGreaterThanOrEqual(results[i]!.score);
    }
  });

  it("respects maxResults", () => {
    const results = fuzzySearch("a", items, (i) => i.name, 2);
    expect(results.length).toBeLessThanOrEqual(2);
  });

  it("returns empty for no matches", () => {
    const results = fuzzySearch("zzz", items, (i) => i.name);
    expect(results).toHaveLength(0);
  });
});
