import { describe, it, expect } from "vitest";
import {
  parseMarkdown,
  parseInline,
  segmentsToText,
  wordWrap,
  wordWrapSegments,
  type InlineSegment,
  type MarkdownLine,
} from "../src/lib/markdown.js";

// ─── parseInline ───

describe("parseInline", () => {
  it("returns plain text for no formatting", () => {
    const result = parseInline("hello world");
    expect(result).toEqual([{ kind: "text", text: "hello world" }]);
  });

  it("parses bold text", () => {
    const result = parseInline("hello **bold** world");
    expect(result).toEqual([
      { kind: "text", text: "hello " },
      { kind: "bold", text: "bold" },
      { kind: "text", text: " world" },
    ]);
  });

  it("parses italic text", () => {
    const result = parseInline("hello *italic* world");
    expect(result).toEqual([
      { kind: "text", text: "hello " },
      { kind: "italic", text: "italic" },
      { kind: "text", text: " world" },
    ]);
  });

  it("parses bold-italic text", () => {
    const result = parseInline("hello ***both*** world");
    expect(result).toEqual([
      { kind: "text", text: "hello " },
      { kind: "bold-italic", text: "both" },
      { kind: "text", text: " world" },
    ]);
  });

  it("parses inline code", () => {
    const result = parseInline("use `const x = 1` here");
    expect(result).toEqual([
      { kind: "text", text: "use " },
      { kind: "code", text: "const x = 1" },
      { kind: "text", text: " here" },
    ]);
  });

  it("parses strikethrough", () => {
    const result = parseInline("~~deleted~~ text");
    expect(result).toEqual([
      { kind: "strikethrough", text: "deleted" },
      { kind: "text", text: " text" },
    ]);
  });

  it("parses highlight", () => {
    const result = parseInline("==highlighted== text");
    expect(result).toEqual([
      { kind: "highlight", text: "highlighted" },
      { kind: "text", text: " text" },
    ]);
  });

  it("parses wiki-links", () => {
    const result = parseInline("see [[My Note]]");
    expect(result).toEqual([
      { kind: "text", text: "see " },
      { kind: "wiki-link", text: "My Note", target: "My Note" },
    ]);
  });

  it("parses aliased wiki-links", () => {
    const result = parseInline("see [[target|display]]");
    expect(result).toEqual([
      { kind: "text", text: "see " },
      { kind: "wiki-link", text: "display", target: "target" },
    ]);
  });

  it("parses markdown links", () => {
    const result = parseInline("visit [Google](https://google.com)");
    expect(result).toEqual([
      { kind: "text", text: "visit " },
      { kind: "link", text: "Google", target: "https://google.com" },
    ]);
  });

  it("parses images", () => {
    const result = parseInline("![alt text](url)");
    expect(result).toEqual([{ kind: "image", alt: "alt text" }]);
  });

  it("handles mixed inline formatting", () => {
    const result = parseInline("**bold** and *italic* and `code`");
    expect(result).toHaveLength(5);
    expect(result[0]).toEqual({ kind: "bold", text: "bold" });
    expect(result[1]).toEqual({ kind: "text", text: " and " });
    expect(result[2]).toEqual({ kind: "italic", text: "italic" });
    expect(result[3]).toEqual({ kind: "text", text: " and " });
    expect(result[4]).toEqual({ kind: "code", text: "code" });
  });

  it("handles unclosed markers as plain text", () => {
    const result = parseInline("hello **unclosed");
    // Should include the ** as text since it's unclosed
    expect(segmentsToText(result)).toBe("hello **unclosed");
  });
});

// ─── parseMarkdown ───

describe("parseMarkdown", () => {
  it("parses headings", () => {
    const result = parseMarkdown("# H1\n## H2\n### H3");
    expect(result).toHaveLength(3);
    expect(result[0]!.type).toBe("h1");
    expect(result[1]!.type).toBe("h2");
    expect(result[2]!.type).toBe("h3");
  });

  it("parses code blocks", () => {
    const result = parseMarkdown("```js\nconst x = 1;\n```");
    expect(result).toHaveLength(3);
    expect(result[0]!.type).toBe("code-start");
    expect(result[0]!.language).toBe("js");
    expect(result[1]!.type).toBe("code");
    expect(result[2]!.type).toBe("code-end");
  });

  it("parses unordered lists", () => {
    const result = parseMarkdown("- item 1\n- item 2\n  - nested");
    expect(result).toHaveLength(3);
    expect(result[0]!.type).toBe("list-item");
    expect(result[1]!.type).toBe("list-item");
    expect(result[2]!.type).toBe("list-item");
    expect(result[2]!.indent).toBe(1);
  });

  it("parses ordered lists preserving ordinals", () => {
    const result = parseMarkdown("1. first\n2. second\n3. third");
    expect(result).toHaveLength(3);
    expect(result[0]!.type).toBe("ordered-list-item");
    expect(result[0]!.ordinal).toBe(1);
    expect(result[2]!.ordinal).toBe(3);
  });

  it("parses checkboxes before unordered lists", () => {
    const result = parseMarkdown("- [x] done\n- [ ] todo\n- plain item");
    expect(result).toHaveLength(3);
    expect(result[0]!.type).toBe("checkbox");
    expect(result[0]!.checked).toBe(true);
    expect(result[1]!.type).toBe("checkbox");
    expect(result[1]!.checked).toBe(false);
    expect(result[2]!.type).toBe("list-item");
  });

  it("parses horizontal rules", () => {
    const result = parseMarkdown("text\n---\nmore");
    expect(result[1]!.type).toBe("hr");
  });

  it("parses blockquotes with depth", () => {
    const result = parseMarkdown("> simple\n>> nested");
    expect(result).toHaveLength(2);
    expect(result[0]!.type).toBe("blockquote");
    expect(result[0]!.quoteDepth).toBe(1);
    expect(result[1]!.type).toBe("blockquote");
    expect(result[1]!.quoteDepth).toBe(2);
  });

  it("parses callouts", () => {
    const result = parseMarkdown("> [!warning] Be careful\n> Body text");
    expect(result).toHaveLength(2);
    expect(result[0]!.type).toBe("callout-start");
    expect(result[0]!.calloutType).toBe("warning");
    expect(result[0]!.calloutTitle).toBe("Be careful");
    expect(result[1]!.type).toBe("callout-body");
  });

  it("parses tables", () => {
    const md = "| A | B |\n|---|---|\n| 1 | 2 |";
    const result = parseMarkdown(md);
    expect(result).toHaveLength(3);
    expect(result[0]!.type).toBe("table-header");
    expect(result[1]!.type).toBe("table-separator");
    expect(result[2]!.type).toBe("table-row");
    expect(result[0]!.cells).toHaveLength(2);
  });

  it("parses empty lines", () => {
    const result = parseMarkdown("text\n\nmore text");
    expect(result).toHaveLength(3);
    expect(result[1]!.type).toBe("empty");
  });

  it("handles empty content", () => {
    const result = parseMarkdown("");
    expect(result).toHaveLength(1);
    expect(result[0]!.type).toBe("empty");
  });
});

// ─── segmentsToText ───

describe("segmentsToText", () => {
  it("concatenates segment text", () => {
    const segments: InlineSegment[] = [
      { kind: "text", text: "hello " },
      { kind: "bold", text: "world" },
    ];
    expect(segmentsToText(segments)).toBe("hello world");
  });

  it("converts images to [img: alt]", () => {
    const segments: InlineSegment[] = [
      { kind: "text", text: "see " },
      { kind: "image", alt: "photo" },
    ];
    expect(segmentsToText(segments)).toBe("see [img: photo]");
  });
});

// ─── wordWrap ───

describe("wordWrap", () => {
  it("returns single line if within width", () => {
    expect(wordWrap("short text", 40)).toEqual(["short text"]);
  });

  it("wraps at word boundaries", () => {
    const result = wordWrap("the quick brown fox jumps", 12);
    expect(result.length).toBeGreaterThan(1);
    for (const line of result) {
      expect(line.length).toBeLessThanOrEqual(12);
    }
  });

  it("handles single long word", () => {
    const result = wordWrap("superlongword", 5);
    expect(result.length).toBeGreaterThanOrEqual(1);
  });
});

// ─── wordWrapSegments ───

describe("wordWrapSegments", () => {
  it("returns single line if within width", () => {
    const segments: InlineSegment[] = [
      { kind: "text", text: "short" },
    ];
    const result = wordWrapSegments(segments, 40);
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual(segments);
  });

  it("preserves formatting across wraps", () => {
    const segments: InlineSegment[] = [
      { kind: "text", text: "This is " },
      { kind: "bold", text: "bold text" },
      { kind: "text", text: " and more words that should wrap here" },
    ];
    const result = wordWrapSegments(segments, 20);
    expect(result.length).toBeGreaterThan(1);

    // Check that bold segments are still present in wrapped output
    const allSegments = result.flat();
    const hasBold = allSegments.some((s) => s.kind === "bold");
    expect(hasBold).toBe(true);
  });

  it("handles segments shorter than width", () => {
    const segments: InlineSegment[] = [
      { kind: "bold", text: "hi" },
    ];
    const result = wordWrapSegments(segments, 40);
    expect(result).toHaveLength(1);
  });

  it("merges adjacent same-kind segments", () => {
    const segments: InlineSegment[] = [
      { kind: "text", text: "word1 " },
      { kind: "text", text: "word2 " },
      { kind: "text", text: "word3" },
    ];
    const result = wordWrapSegments(segments, 100);
    expect(result).toHaveLength(1);
    // Adjacent text segments should be merged
    expect(result[0]!.length).toBeLessThanOrEqual(segments.length);
  });
});
