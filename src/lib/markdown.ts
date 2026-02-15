/**
 * Terminal markdown renderer for Obsidian notes.
 *
 * Parses markdown into structured lines with inline segments,
 * supporting bold, italic, code, strikethrough, highlights,
 * wiki-links, tables, callouts, and nested blockquotes.
 */

// ─── Inline Segment Types ───

export type InlineSegment =
  | { kind: "text"; text: string }
  | { kind: "bold"; text: string }
  | { kind: "italic"; text: string }
  | { kind: "bold-italic"; text: string }
  | { kind: "code"; text: string }
  | { kind: "strikethrough"; text: string }
  | { kind: "highlight"; text: string }
  | { kind: "link"; text: string; target: string }
  | { kind: "wiki-link"; text: string; target: string }
  | { kind: "image"; alt: string };

// ─── Line Types ───

export interface MarkdownLine {
  segments: InlineSegment[];
  type:
    | "h1" | "h2" | "h3" | "h4" | "h5" | "h6"
    | "paragraph"
    | "code" | "code-start" | "code-end"
    | "blockquote"
    | "list-item"
    | "ordered-list-item"
    | "checkbox"
    | "hr"
    | "empty"
    | "table-header" | "table-separator" | "table-row"
    | "callout-start" | "callout-body";
  indent?: number;
  /** For ordered lists, the ordinal number */
  ordinal?: number;
  /** For checkboxes */
  checked?: boolean;
  /** For blockquotes, nesting depth (1 = >, 2 = >> etc.) */
  quoteDepth?: number;
  /** For callouts, the type (note, warning, tip, etc.) */
  calloutType?: string;
  /** For callouts, the optional title */
  calloutTitle?: string;
  /** For tables, the parsed cells */
  cells?: InlineSegment[][];
  /** For tables, column alignments */
  alignments?: ("left" | "center" | "right" | null)[];
  /** For code-start, the language */
  language?: string;
}

// ─── Main Parser ───

export function parseMarkdown(content: string): MarkdownLine[] {
  const lines = content.split("\n");
  const result: MarkdownLine[] = [];
  let inCodeBlock = false;
  let inCallout = false;
  let calloutType = "";
  let calloutTitle = "";

  // Table accumulator
  let tableLines: string[] = [];

  const flushTable = () => {
    if (tableLines.length >= 2) {
      result.push(...parseTable(tableLines));
    } else {
      // Not really a table, render as paragraphs
      for (const tl of tableLines) {
        result.push({ segments: parseInline(tl), type: "paragraph" });
      }
    }
    tableLines = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;

    // ── Code block fences ──
    if (line.trimStart().startsWith("```")) {
      if (tableLines.length > 0) flushTable();
      if (!inCodeBlock) {
        inCodeBlock = true;
        const lang = line.trimStart().slice(3).trim();
        result.push({
          segments: lang ? [{ kind: "text", text: lang }] : [],
          type: "code-start",
          language: lang || undefined,
        });
      } else {
        inCodeBlock = false;
        result.push({ segments: [], type: "code-end" });
      }
      inCallout = false;
      continue;
    }

    if (inCodeBlock) {
      result.push({ segments: [{ kind: "code", text: line }], type: "code" });
      continue;
    }

    // ── Table detection (pipe lines) ──
    if (line.trim().startsWith("|") && line.trim().endsWith("|")) {
      inCallout = false;
      tableLines.push(line);
      continue;
    } else if (tableLines.length > 0) {
      flushTable();
    }

    // ── Empty lines ──
    if (line.trim() === "") {
      inCallout = false;
      result.push({ segments: [], type: "empty" });
      continue;
    }

    // ── Horizontal rules ──
    if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(line.trim())) {
      inCallout = false;
      result.push({ segments: [{ kind: "text", text: "\u2500".repeat(40) }], type: "hr" });
      continue;
    }

    // ── Headings ──
    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      inCallout = false;
      const level = headingMatch[1]!.length as 1 | 2 | 3 | 4 | 5 | 6;
      result.push({
        segments: parseInline(headingMatch[2]!),
        type: `h${level}`,
      });
      continue;
    }

    // ── Blockquotes (including callouts and nested) ──
    const quoteMatch = line.match(/^(>+)\s?(.*)/);
    if (quoteMatch) {
      const depth = quoteMatch[1]!.length;
      const inner = quoteMatch[2] ?? "";

      // Callout detection: > [!type] optional title
      const calloutMatch = inner.match(/^\[!(\w+)\]\s*(.*)?$/);
      if (calloutMatch && depth === 1) {
        inCallout = true;
        calloutType = calloutMatch[1]!.toLowerCase();
        calloutTitle = calloutMatch[2]?.trim() || calloutType.charAt(0).toUpperCase() + calloutType.slice(1);
        result.push({
          segments: [{ kind: "text", text: calloutTitle }],
          type: "callout-start",
          calloutType,
          calloutTitle,
          quoteDepth: depth,
        });
        continue;
      }

      if (inCallout && depth === 1) {
        result.push({
          segments: parseInline(inner),
          type: "callout-body",
          calloutType,
          quoteDepth: depth,
        });
        continue;
      }

      // Regular blockquote
      result.push({
        segments: parseInline(inner),
        type: "blockquote",
        quoteDepth: depth,
      });
      continue;
    } else {
      inCallout = false;
    }

    // ── Checkbox items (MUST be before unordered list) ──
    const checkMatch = line.match(/^(\s*)[-*+]\s+\[([ xX])\]\s+(.+)$/);
    if (checkMatch) {
      const indent = Math.floor((checkMatch[1]?.length ?? 0) / 2);
      const checked = checkMatch[2] !== " ";
      result.push({
        segments: parseInline(checkMatch[3]!),
        type: "checkbox",
        indent,
        checked,
      });
      continue;
    }

    // ── Unordered list items ──
    const ulMatch = line.match(/^(\s*)[-*+]\s+(.+)$/);
    if (ulMatch) {
      const indent = Math.floor((ulMatch[1]?.length ?? 0) / 2);
      result.push({
        segments: parseInline(ulMatch[2]!),
        type: "list-item",
        indent,
      });
      continue;
    }

    // ── Ordered list items ──
    const olMatch = line.match(/^(\s*)(\d+)\.\s+(.+)$/);
    if (olMatch) {
      const indent = Math.floor((olMatch[1]?.length ?? 0) / 2);
      const ordinal = parseInt(olMatch[2]!, 10);
      result.push({
        segments: parseInline(olMatch[3]!),
        type: "ordered-list-item",
        indent,
        ordinal,
      });
      continue;
    }

    // ── Regular paragraph ──
    result.push({ segments: parseInline(line), type: "paragraph" });
  }

  // Flush any trailing table
  if (tableLines.length > 0) flushTable();

  return result;
}

// ─── Inline Parser ───

/**
 * Parse inline markdown into structured segments.
 * Handles: **bold**, *italic*, ***bold-italic***, `code`,
 * ~~strikethrough~~, ==highlight==, [[wiki-links]], [links](url),
 * ![images](url)
 */
export function parseInline(text: string): InlineSegment[] {
  const segments: InlineSegment[] = [];
  let pos = 0;
  let buffer = "";

  const flush = () => {
    if (buffer) {
      segments.push({ kind: "text", text: buffer });
      buffer = "";
    }
  };

  while (pos < text.length) {
    // ── Inline code (backtick) ──
    if (text[pos] === "`") {
      flush();
      const end = text.indexOf("`", pos + 1);
      if (end !== -1) {
        segments.push({ kind: "code", text: text.slice(pos + 1, end) });
        pos = end + 1;
        continue;
      }
    }

    // ── Image: ![alt](url) ──
    if (text[pos] === "!" && text[pos + 1] === "[") {
      const altEnd = text.indexOf("]", pos + 2);
      if (altEnd !== -1 && text[altEnd + 1] === "(") {
        const urlEnd = text.indexOf(")", altEnd + 2);
        if (urlEnd !== -1) {
          flush();
          const alt = text.slice(pos + 2, altEnd);
          segments.push({ kind: "image", alt });
          pos = urlEnd + 1;
          continue;
        }
      }
    }

    // ── Wiki-link: [[target|display]] or [[target]] ──
    if (text[pos] === "[" && text[pos + 1] === "[") {
      const end = text.indexOf("]]", pos + 2);
      if (end !== -1) {
        flush();
        const inner = text.slice(pos + 2, end);
        const pipeIdx = inner.indexOf("|");
        if (pipeIdx !== -1) {
          segments.push({
            kind: "wiki-link",
            text: inner.slice(pipeIdx + 1),
            target: inner.slice(0, pipeIdx),
          });
        } else {
          segments.push({
            kind: "wiki-link",
            text: inner,
            target: inner,
          });
        }
        pos = end + 2;
        continue;
      }
    }

    // ── Markdown link: [text](url) ──
    if (text[pos] === "[" && text[pos - 1] !== "!") {
      const textEnd = text.indexOf("]", pos + 1);
      if (textEnd !== -1 && text[textEnd + 1] === "(") {
        const urlEnd = text.indexOf(")", textEnd + 2);
        if (urlEnd !== -1) {
          flush();
          const linkText = text.slice(pos + 1, textEnd);
          const url = text.slice(textEnd + 2, urlEnd);
          segments.push({ kind: "link", text: linkText, target: url });
          pos = urlEnd + 1;
          continue;
        }
      }
    }

    // ── Highlight: ==text== ──
    if (text[pos] === "=" && text[pos + 1] === "=") {
      const end = text.indexOf("==", pos + 2);
      if (end !== -1) {
        flush();
        segments.push({ kind: "highlight", text: text.slice(pos + 2, end) });
        pos = end + 2;
        continue;
      }
    }

    // ── Strikethrough: ~~text~~ ──
    if (text[pos] === "~" && text[pos + 1] === "~") {
      const end = text.indexOf("~~", pos + 2);
      if (end !== -1) {
        flush();
        segments.push({ kind: "strikethrough", text: text.slice(pos + 2, end) });
        pos = end + 2;
        continue;
      }
    }

    // ── Bold-italic: ***text*** ──
    if (text[pos] === "*" && text[pos + 1] === "*" && text[pos + 2] === "*") {
      const end = text.indexOf("***", pos + 3);
      if (end !== -1) {
        flush();
        segments.push({ kind: "bold-italic", text: text.slice(pos + 3, end) });
        pos = end + 3;
        continue;
      }
    }

    // ── Bold: **text** ──
    if (text[pos] === "*" && text[pos + 1] === "*") {
      const end = text.indexOf("**", pos + 2);
      if (end !== -1) {
        flush();
        segments.push({ kind: "bold", text: text.slice(pos + 2, end) });
        pos = end + 2;
        continue;
      }
    }

    // ── Italic: *text* (but not **) ──
    if (text[pos] === "*" && text[pos + 1] !== "*") {
      const end = text.indexOf("*", pos + 1);
      if (end !== -1 && end > pos + 1) {
        flush();
        segments.push({ kind: "italic", text: text.slice(pos + 1, end) });
        pos = end + 1;
        continue;
      }
    }

    // ── Regular character ──
    buffer += text[pos];
    pos++;
  }

  flush();
  return segments;
}

// ─── Table Parser ───

function parseTable(lines: string[]): MarkdownLine[] {
  const result: MarkdownLine[] = [];
  if (lines.length < 2) return result;

  // Parse separator row to get alignments
  const sepLine = lines[1]!.trim();
  const sepCells = sepLine
    .slice(1, -1) // strip outer pipes
    .split("|")
    .map((c) => c.trim());

  const isSeparator = sepCells.every((c) => /^:?-+:?$/.test(c));
  if (!isSeparator) {
    // Not a valid table, return as paragraphs
    return lines.map((l) => ({ segments: parseInline(l), type: "paragraph" as const }));
  }

  const alignments: ("left" | "center" | "right" | null)[] = sepCells.map((c) => {
    const left = c.startsWith(":");
    const right = c.endsWith(":");
    if (left && right) return "center";
    if (right) return "right";
    if (left) return "left";
    return null;
  });

  // Header row
  const headerCells = parsePipeRow(lines[0]!);
  result.push({
    segments: [],
    type: "table-header",
    cells: headerCells.map((c) => parseInline(c)),
    alignments,
  });

  // Separator
  result.push({
    segments: [],
    type: "table-separator",
    alignments,
  });

  // Data rows
  for (let i = 2; i < lines.length; i++) {
    const cells = parsePipeRow(lines[i]!);
    result.push({
      segments: [],
      type: "table-row",
      cells: cells.map((c) => parseInline(c)),
      alignments,
    });
  }

  return result;
}

function parsePipeRow(line: string): string[] {
  const trimmed = line.trim();
  const inner = trimmed.startsWith("|") ? trimmed.slice(1) : trimmed;
  const withoutTrailing = inner.endsWith("|") ? inner.slice(0, -1) : inner;
  return withoutTrailing.split("|").map((c) => c.trim());
}

// ─── Utility ───

/**
 * Get plain text from segments (for measuring width, etc.)
 */
export function segmentsToText(segments: InlineSegment[]): string {
  return segments
    .map((s) => {
      switch (s.kind) {
        case "image":
          return `[img: ${s.alt}]`;
        default:
          return s.text;
      }
    })
    .join("");
}

/**
 * Word-wrap text to a given width, returning multiple lines.
 */
export function wordWrap(text: string, width: number): string[] {
  if (text.length <= width) return [text];

  const words = text.split(/(\s+)/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (current.length + word.length > width && current.trim().length > 0) {
      lines.push(current);
      current = word.trimStart();
    } else {
      current += word;
    }
  }

  if (current.trim().length > 0) {
    lines.push(current);
  }

  return lines.length > 0 ? lines : [text];
}

/**
 * Word-wrap inline segments to a given width, preserving formatting.
 *
 * Returns an array of segment arrays (one per wrapped line).
 * Splits at word boundaries within segments while keeping each
 * segment's kind intact across the split.
 */
export function wordWrapSegments(
  segments: InlineSegment[],
  width: number,
): InlineSegment[][] {
  const totalLen = segments.reduce((sum, s) => sum + segmentText(s).length, 0);
  if (totalLen <= width) return [segments];

  // Tokenize all segments into words that carry their formatting
  interface Token {
    text: string;
    kind: InlineSegment["kind"];
    // Extra fields for link/wiki-link/image
    target?: string;
    alt?: string;
  }

  const tokens: Token[] = [];
  for (const seg of segments) {
    const txt = segmentText(seg);
    const kind = seg.kind;
    const target = "target" in seg ? seg.target : undefined;
    const alt = seg.kind === "image" ? seg.alt : undefined;

    // Split on whitespace, keeping the whitespace tokens
    const parts = txt.split(/(\s+)/);
    for (const part of parts) {
      if (part.length > 0) {
        tokens.push({ text: part, kind, target, alt });
      }
    }
  }

  // Build lines from tokens
  const lines: InlineSegment[][] = [];
  let currentLine: InlineSegment[] = [];
  let lineLen = 0;

  const flushLine = () => {
    if (currentLine.length > 0) {
      lines.push(mergeAdjacentSegments(currentLine));
      currentLine = [];
      lineLen = 0;
    }
  };

  for (const token of tokens) {
    const isWhitespace = /^\s+$/.test(token.text);

    if (lineLen + token.text.length > width && lineLen > 0 && !isWhitespace) {
      flushLine();
      // Skip leading whitespace on new line
      if (isWhitespace) continue;
    }

    // Skip leading whitespace on a fresh line
    if (lineLen === 0 && isWhitespace) continue;

    currentLine.push(tokenToSegment(token));
    lineLen += token.text.length;
  }

  flushLine();
  return lines.length > 0 ? lines : [segments];
}

function segmentText(seg: InlineSegment): string {
  if (seg.kind === "image") return `[img: ${seg.alt}]`;
  return seg.text;
}

interface TokenLike {
  text: string;
  kind: InlineSegment["kind"];
  target?: string;
  alt?: string;
}

function tokenToSegment(token: TokenLike): InlineSegment {
  switch (token.kind) {
    case "link":
      return { kind: "link", text: token.text, target: token.target ?? "" };
    case "wiki-link":
      return { kind: "wiki-link", text: token.text, target: token.target ?? "" };
    case "image":
      return { kind: "image", alt: token.alt ?? token.text };
    default:
      return { kind: token.kind, text: token.text } as InlineSegment;
  }
}

/**
 * Merge adjacent segments of the same kind into one segment.
 */
function mergeAdjacentSegments(segments: InlineSegment[]): InlineSegment[] {
  if (segments.length <= 1) return segments;

  const merged: InlineSegment[] = [segments[0]!];

  for (let i = 1; i < segments.length; i++) {
    const prev = merged[merged.length - 1]!;
    const cur = segments[i]!;

    // Merge if same kind (and same target for links)
    if (
      prev.kind === cur.kind &&
      prev.kind !== "image" &&
      cur.kind !== "image"
    ) {
      const prevTarget = "target" in prev ? prev.target : undefined;
      const curTarget = "target" in cur ? cur.target : undefined;
      if (prevTarget === curTarget) {
        // Merge by concatenating text
        const mergedSeg = { ...prev, text: prev.text + cur.text } as InlineSegment;
        merged[merged.length - 1] = mergedSeg;
        continue;
      }
    }
    merged.push(cur);
  }

  return merged;
}
