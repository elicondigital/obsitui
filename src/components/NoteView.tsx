import React from "react";
import { Box, Text } from "ink";
import type { VaultNote } from "../lib/vault.js";
import {
  parseMarkdown,
  segmentsToText,
  wordWrap,
  type MarkdownLine,
  type InlineSegment,
} from "../lib/markdown.js";

interface NoteViewProps {
  note: VaultNote | null;
  width: number;
  height: number;
  scrollOffset: number;
}

export function NoteView({ note, width, height, scrollOffset }: NoteViewProps) {
  if (!note) {
    return (
      <Box
        flexDirection="column"
        width={width}
        height={height}
        borderStyle="single"
        borderColor="gray"
        alignItems="center"
        justifyContent="center"
      >
        <Text dimColor>No note selected</Text>
        <Text dimColor>Use arrow keys to navigate</Text>
        <Text dimColor>Press Enter to open a note</Text>
      </Box>
    );
  }

  const maxWidth = width - 4; // account for border + padding
  const parsed = note.content ? parseMarkdown(note.content) : [];

  // Expand word-wrapped paragraphs into multiple display lines
  const displayLines = expandLines(parsed, maxWidth);
  const maxVisible = height - 4; // header + border + footer
  const clampedOffset = Math.min(scrollOffset, Math.max(0, displayLines.length - maxVisible));
  const visibleLines = displayLines.slice(clampedOffset, clampedOffset + maxVisible);

  return (
    <Box
      flexDirection="column"
      width={width}
      height={height}
      borderStyle="single"
      borderColor="gray"
    >
      {/* Header */}
      <Box paddingX={1} justifyContent="space-between">
        <Text bold color="green">
          {note.name}
        </Text>
        {note.tags && note.tags.length > 0 && (
          <Text dimColor>
            {note.tags.map((t) => `#${t}`).join(" ")}
          </Text>
        )}
      </Box>

      {/* Frontmatter bar */}
      {note.frontmatter && Object.keys(note.frontmatter).length > 0 && (
        <Box paddingX={1}>
          <Text dimColor>
            {Object.entries(note.frontmatter)
              .filter(([k]) => k !== "tags")
              .map(([k, v]) => `${k}: ${String(v)}`)
              .join(" | ")}
          </Text>
        </Box>
      )}

      {/* Content */}
      <Box flexDirection="column" paddingX={1} flexGrow={1}>
        {visibleLines.map((line, i) => (
          <MarkdownLineView key={`${clampedOffset + i}`} line={line} maxWidth={maxWidth} />
        ))}
      </Box>

      {/* Scroll indicator */}
      {displayLines.length > maxVisible && (
        <Box paddingX={1} justifyContent="flex-end">
          <Text dimColor>
            {clampedOffset + 1}-
            {Math.min(clampedOffset + maxVisible, displayLines.length)}/{displayLines.length}
          </Text>
        </Box>
      )}
    </Box>
  );
}

/**
 * Exported for App.tsx to compute total line count for scroll clamping.
 */
export function computeDisplayLineCount(content: string, maxWidth: number): number {
  const parsed = parseMarkdown(content);
  return expandLines(parsed, maxWidth).length;
}

// ─── Expand lines (word wrapping) ───

function expandLines(lines: MarkdownLine[], maxWidth: number): MarkdownLine[] {
  const result: MarkdownLine[] = [];

  for (const line of lines) {
    if (line.type === "paragraph" || line.type === "callout-body") {
      const text = segmentsToText(line.segments);
      if (text.length > maxWidth) {
        const wrapped = wordWrap(text, maxWidth);
        for (const w of wrapped) {
          // Re-parse each wrapped line to preserve inline segments
          // This is a simplification — for very long segments, it
          // loses segment boundaries at wrap points. Acceptable tradeoff.
          result.push({ ...line, segments: [{ kind: "text", text: w }] });
        }
        continue;
      }
    }
    result.push(line);
  }

  return result;
}

// ─── Line Renderer ───

interface MarkdownLineViewProps {
  line: MarkdownLine;
  maxWidth: number;
}

// Callout styling per type
const CALLOUT_STYLES: Record<string, { icon: string; color: string }> = {
  note: { icon: "i", color: "blue" },
  info: { icon: "i", color: "blue" },
  tip: { icon: "*", color: "green" },
  hint: { icon: "*", color: "green" },
  important: { icon: "!", color: "magenta" },
  warning: { icon: "!", color: "yellow" },
  caution: { icon: "!", color: "yellow" },
  danger: { icon: "x", color: "red" },
  error: { icon: "x", color: "red" },
  bug: { icon: "~", color: "red" },
  example: { icon: ">", color: "magenta" },
  quote: { icon: '"', color: "gray" },
  abstract: { icon: "=", color: "cyan" },
  summary: { icon: "=", color: "cyan" },
  todo: { icon: "o", color: "cyan" },
  success: { icon: "v", color: "green" },
  check: { icon: "v", color: "green" },
  done: { icon: "v", color: "green" },
  question: { icon: "?", color: "yellow" },
  help: { icon: "?", color: "yellow" },
  faq: { icon: "?", color: "yellow" },
  failure: { icon: "x", color: "red" },
  fail: { icon: "x", color: "red" },
  missing: { icon: "x", color: "red" },
};

function MarkdownLineView({ line, maxWidth }: MarkdownLineViewProps) {
  switch (line.type) {
    case "h1":
      return (
        <Text bold color="magenta">
          {"# "}<InlineText segments={line.segments} />
        </Text>
      );
    case "h2":
      return (
        <Text bold color="blue">
          {"## "}<InlineText segments={line.segments} />
        </Text>
      );
    case "h3":
      return (
        <Text bold color="cyan">
          {"### "}<InlineText segments={line.segments} />
        </Text>
      );
    case "h4":
    case "h5":
    case "h6":
      return (
        <Text bold dimColor>
          {"#".repeat(Number(line.type[1]))}{" "}<InlineText segments={line.segments} />
        </Text>
      );

    case "code-start":
      return (
        <Text color="gray">
          {"\u250C" + "\u2500".repeat(Math.min(maxWidth - 2, 40))}
          {line.language ? <Text color="gray" dimColor>{` ${line.language}`}</Text> : null}
        </Text>
      );
    case "code":
      return (
        <Text color="green">
          {"\u2502 "}<InlineText segments={line.segments} />
        </Text>
      );
    case "code-end":
      return (
        <Text color="gray">
          {"\u2514" + "\u2500".repeat(Math.min(maxWidth - 2, 40))}
        </Text>
      );

    case "blockquote": {
      const depth = line.quoteDepth ?? 1;
      const prefix = "\u2502 ".repeat(depth);
      return (
        <Text color="gray" italic>
          {prefix}<InlineText segments={line.segments} />
        </Text>
      );
    }

    case "callout-start": {
      const style = CALLOUT_STYLES[line.calloutType ?? "note"] ?? CALLOUT_STYLES.note!;
      return (
        <Text color={style.color} bold>
          {`[${style.icon}] `}<InlineText segments={line.segments} />
        </Text>
      );
    }
    case "callout-body": {
      const style = CALLOUT_STYLES[line.calloutType ?? "note"] ?? CALLOUT_STYLES.note!;
      return (
        <Text color={style.color}>
          {"\u2502 "}<InlineText segments={line.segments} />
        </Text>
      );
    }

    case "checkbox": {
      const indent = "  ".repeat(line.indent ?? 0);
      const marker = line.checked ? "[x]" : "[ ]";
      return (
        <Text>
          {indent}{marker}{" "}
          {line.checked ? (
            <Text strikethrough dimColor><InlineText segments={line.segments} /></Text>
          ) : (
            <InlineText segments={line.segments} />
          )}
        </Text>
      );
    }

    case "list-item": {
      const indent = "  ".repeat(line.indent ?? 0);
      return (
        <Text>
          {indent}{"* "}<InlineText segments={line.segments} />
        </Text>
      );
    }
    case "ordered-list-item": {
      const indent = "  ".repeat(line.indent ?? 0);
      return (
        <Text>
          {indent}{line.ordinal ?? 1}{". "}<InlineText segments={line.segments} />
        </Text>
      );
    }

    case "table-header": {
      if (!line.cells) return <Text> </Text>;
      return <TableRow cells={line.cells} bold maxWidth={maxWidth} />;
    }
    case "table-separator": {
      return (
        <Text dimColor>
          {"\u2500".repeat(Math.min(maxWidth, 60))}
        </Text>
      );
    }
    case "table-row": {
      if (!line.cells) return <Text> </Text>;
      return <TableRow cells={line.cells} bold={false} maxWidth={maxWidth} />;
    }

    case "hr":
      return <Text dimColor>{"\u2500".repeat(Math.min(maxWidth, 40))}</Text>;

    case "empty":
      return <Text> </Text>;

    case "paragraph":
    default:
      return <InlineText segments={line.segments} />;
  }
}

// ─── Inline Segment Renderer ───

interface InlineTextProps {
  segments: InlineSegment[];
}

function InlineText({ segments }: InlineTextProps) {
  if (segments.length === 0) return <Text> </Text>;

  return (
    <Text>
      {segments.map((seg, i) => {
        switch (seg.kind) {
          case "bold":
            return <Text key={i} bold>{seg.text}</Text>;
          case "italic":
            return <Text key={i} italic>{seg.text}</Text>;
          case "bold-italic":
            return <Text key={i} bold italic>{seg.text}</Text>;
          case "code":
            return <Text key={i} color="green">{seg.text}</Text>;
          case "strikethrough":
            return <Text key={i} strikethrough dimColor>{seg.text}</Text>;
          case "highlight":
            return <Text key={i} backgroundColor="yellow" color="black">{seg.text}</Text>;
          case "link":
            return <Text key={i} color="blue" underline>{seg.text}</Text>;
          case "wiki-link":
            return <Text key={i} color="cyan" underline>{seg.text}</Text>;
          case "image":
            return <Text key={i} dimColor>[img: {seg.alt}]</Text>;
          case "text":
          default:
            return <Text key={i}>{seg.text}</Text>;
        }
      })}
    </Text>
  );
}

// ─── Table Row Renderer ───

interface TableRowProps {
  cells: InlineSegment[][];
  bold: boolean;
  maxWidth: number;
}

function TableRow({ cells, bold, maxWidth }: TableRowProps) {
  const colWidth = Math.max(8, Math.floor((maxWidth - cells.length - 1) / cells.length));

  return (
    <Box>
      {cells.map((cell, i) => {
        const text = cell.map((s) => ("text" in s ? s.text : "")).join("");
        const padded = text.length > colWidth
          ? text.slice(0, colWidth - 1) + "\u2026"
          : text.padEnd(colWidth);

        return (
          <Box key={i} width={colWidth + 1}>
            <Text bold={bold}>
              {padded}
              {i < cells.length - 1 ? "\u2502" : ""}
            </Text>
          </Box>
        );
      })}
    </Box>
  );
}
