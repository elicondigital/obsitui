import React from "react";
import { Box, Text } from "ink";
import type { VaultNote } from "../lib/vault.js";
import {
  parseMarkdown,
  segmentsToText,
  wordWrapSegments,
  type MarkdownLine,
  type InlineSegment,
} from "../lib/markdown.js";
import {
  ACCENT,
  ACCENT_SECONDARY,
  ACCENT_TERTIARY,
  TEXT_MUTED,
  TEXT_DIM,
  TEXT_SECONDARY,
  HEADING_H1_COLOR,
  HEADING_H2_COLOR,
  HEADING_H3_COLOR,
  HEADING_MINOR_COLOR,
  CODE_COLOR,
  LINK_COLOR,
  WIKILINK_COLOR,
  BLOCKQUOTE_COLOR,
  HIGHLIGHT_COLOR,
  SEPARATOR_THIN,
  SEPARATOR_DOT,
  BULLET,
  CHECKBOX_DONE,
  CHECKBOX_EMPTY,
  CODE_TOP_LEFT,
  CODE_BOTTOM_LEFT,
  CODE_TOP_RIGHT,
  CODE_BOTTOM_RIGHT,
  CODE_HORIZONTAL,
  CODE_VERTICAL,
  VERTICAL_BAR,
  CALLOUT_ICONS,
  COLOR_WARNING,
  COLOR_ERROR,
  COLOR_SUCCESS,
  COLOR_INFO,
  ICON_DOT,
  ICON_BOOKMARK,
  repeat,
} from "../theme.js";

interface NoteViewProps {
  note: VaultNote | null;
  width: number;
  height: number;
  scrollOffset: number;
  isBookmarked?: boolean;
  /** False dims the title when another pane has focus */
  focused?: boolean;
}

export function NoteView({ note, width, height, scrollOffset, isBookmarked, focused = true }: NoteViewProps) {
  if (!note) {
    return (
      <Box
        flexDirection="column"
        width={width}
        height={height}
        alignItems="center"
        justifyContent="center"
      >
        <Text color={TEXT_DIM}>{"\u25C7"} No note selected</Text>
        <Text> </Text>
        <Text color={TEXT_DIM}>Navigate with j/k, open with Enter</Text>
        <Text color={TEXT_DIM}>Press ? for help</Text>
      </Box>
    );
  }

  const maxWidth = width - 4;
  const parsed = note.content ? parseMarkdown(note.content) : [];

  const displayLines = expandLines(parsed, maxWidth);
  const maxVisible = height - 3; // header + separator + scroll
  const clampedOffset = Math.min(scrollOffset, Math.max(0, displayLines.length - maxVisible));
  const visibleLines = displayLines.slice(clampedOffset, clampedOffset + maxVisible);

  // Scroll progress
  const total = displayLines.length;
  const progress = total <= maxVisible
    ? ""
    : `${Math.round(((clampedOffset + maxVisible) / total) * 100)}%`;

  // Scroll bar
  const showScrollbar = total > maxVisible;
  const thumbSize = Math.max(1, Math.round((maxVisible / total) * maxVisible));
  const scrollRatio = total > maxVisible
    ? clampedOffset / (total - maxVisible)
    : 0;
  const thumbPos = Math.floor(scrollRatio * (maxVisible - thumbSize));

  return (
    <Box flexDirection="column" width={width} height={height}>
      {/* Header */}
      <Box paddingX={2} height={1} justifyContent="space-between">
        <Box>
          <Text color={focused ? HEADING_H1_COLOR : TEXT_DIM} bold>{"\u25C6"} </Text>
          <Text bold={focused} color={focused ? undefined : TEXT_MUTED}>{note.name}</Text>
          {isBookmarked && <Text color={ACCENT_SECONDARY}> {ICON_BOOKMARK}</Text>}
        </Box>
        <Box gap={2}>
          {note.tags && note.tags.length > 0 && (
            <Text color={ACCENT_TERTIARY}>
              {note.tags.map((t) => `#${t}`).join("  ")}
            </Text>
          )}
          {progress && <Text color={TEXT_DIM}>{progress}</Text>}
        </Box>
      </Box>

      {/* Separator */}
      <Box paddingX={2} height={1}>
        <Text color={TEXT_DIM}>{repeat(SEPARATOR_THIN, Math.max(0, width - 4))}</Text>
      </Box>

      {/* Content with optional scrollbar */}
      <Box flexDirection="row" flexGrow={1}>
        <Box flexDirection="column" paddingLeft={2} paddingRight={showScrollbar ? 1 : 2} width={showScrollbar ? width - 1 : width}>
          {visibleLines.map((line, i) => (
            <MarkdownLineView key={`${clampedOffset + i}`} line={line} maxWidth={showScrollbar ? maxWidth - 1 : maxWidth} />
          ))}
        </Box>
        {showScrollbar && (
          <Box flexDirection="column" width={1}>
            {Array.from({ length: maxVisible }, (_, i) => {
              const inThumb = i >= thumbPos && i < thumbPos + thumbSize;
              return (
                <Text key={i} color={inThumb ? ACCENT : TEXT_DIM}>
                  {inThumb ? "\u2588" : "\u2506"}
                </Text>
              );
            })}
          </Box>
        )}
      </Box>
    </Box>
  );
}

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
        const wrappedLines = wordWrapSegments(line.segments, maxWidth);
        for (const segments of wrappedLines) {
          result.push({ ...line, segments });
        }
        continue;
      }
    }
    result.push(line);
  }

  return result;
}

// ─── Callout styling ───

const CALLOUT_COLORS: Record<string, string> = {
  note: COLOR_INFO, info: COLOR_INFO,
  tip: COLOR_SUCCESS, hint: COLOR_SUCCESS,
  important: "#e879f9",
  warning: COLOR_WARNING, caution: COLOR_WARNING,
  danger: COLOR_ERROR, error: COLOR_ERROR,
  bug: COLOR_ERROR,
  example: "#e879f9",
  quote: BLOCKQUOTE_COLOR,
  abstract: ACCENT_TERTIARY, summary: ACCENT_TERTIARY,
  todo: ACCENT_TERTIARY,
  success: COLOR_SUCCESS, check: COLOR_SUCCESS, done: COLOR_SUCCESS,
  question: COLOR_WARNING, help: COLOR_WARNING, faq: COLOR_WARNING,
  failure: COLOR_ERROR, fail: COLOR_ERROR, missing: COLOR_ERROR,
};

// ─── Line Renderer ───

interface MarkdownLineViewProps {
  line: MarkdownLine;
  maxWidth: number;
}

function MarkdownLineView({ line, maxWidth }: MarkdownLineViewProps) {
  switch (line.type) {
    case "h1":
      return (
        <Box flexDirection="column">
          <Text bold color={HEADING_H1_COLOR}>
            <InlineText segments={line.segments} />
          </Text>
          <Text color={HEADING_H1_COLOR}>
            {repeat(SEPARATOR_THIN, Math.min(segmentsToText(line.segments).length + 2, maxWidth))}
          </Text>
        </Box>
      );
    case "h2":
      return (
        <Text bold color={HEADING_H2_COLOR}>
          {SEPARATOR_DOT + " "}<InlineText segments={line.segments} />
        </Text>
      );
    case "h3":
      return (
        <Text bold color={HEADING_H3_COLOR}>
          {"  "}<InlineText segments={line.segments} />
        </Text>
      );
    case "h4":
    case "h5":
    case "h6":
      return (
        <Text bold color={HEADING_MINOR_COLOR}>
          {"  "}<InlineText segments={line.segments} />
        </Text>
      );

    case "code-start": {
      const langLabel = line.language ? ` ${line.language} ` : "";
      const lineWidth = Math.min(maxWidth - 2, 60);
      const afterLabel = lineWidth - langLabel.length;
      return (
        <Text color={TEXT_DIM}>
          {CODE_TOP_LEFT}{repeat(CODE_HORIZONTAL, afterLabel > 0 ? afterLabel : lineWidth)}
          {langLabel ? <Text color={ACCENT_TERTIARY}>{langLabel}</Text> : null}
          {langLabel && afterLabel > 0 ? "" : ""}
        </Text>
      );
    }
    case "code":
      return (
        <Text>
          <Text color={TEXT_DIM}>{CODE_VERTICAL} </Text>
          <Text color={CODE_COLOR}><InlineText segments={line.segments} /></Text>
        </Text>
      );
    case "code-end":
      return (
        <Text color={TEXT_DIM}>
          {CODE_BOTTOM_LEFT + repeat(CODE_HORIZONTAL, Math.min(maxWidth - 2, 60))}
        </Text>
      );

    case "blockquote": {
      const depth = line.quoteDepth ?? 1;
      const bars: React.ReactNode[] = [];
      for (let d = 0; d < depth; d++) {
        bars.push(
          <Text key={d} color={d === 0 ? ACCENT : TEXT_DIM}>{VERTICAL_BAR}</Text>,
          <Text key={`s${d}`}> </Text>,
        );
      }
      return (
        <Text>
          {bars}
          <Text color={BLOCKQUOTE_COLOR} italic><InlineText segments={line.segments} /></Text>
        </Text>
      );
    }

    case "callout-start": {
      const type = line.calloutType ?? "note";
      const color = CALLOUT_COLORS[type] ?? COLOR_INFO;
      const icon = CALLOUT_ICONS[type] ?? "\u2139";
      return (
        <Text color={color} bold>
          {icon}{" "}<InlineText segments={line.segments} />
        </Text>
      );
    }
    case "callout-body": {
      const type = line.calloutType ?? "note";
      const color = CALLOUT_COLORS[type] ?? COLOR_INFO;
      return (
        <Text>
          <Text color={color}>{VERTICAL_BAR} </Text>
          <InlineText segments={line.segments} />
        </Text>
      );
    }

    case "checkbox": {
      const indent = "  ".repeat(line.indent ?? 0);
      const marker = line.checked ? CHECKBOX_DONE : CHECKBOX_EMPTY;
      const markerColor = line.checked ? COLOR_SUCCESS : TEXT_DIM;
      return (
        <Text>
          <Text>{indent}</Text>
          <Text color={markerColor}>{marker} </Text>
          {line.checked ? (
            <Text strikethrough color={TEXT_MUTED}><InlineText segments={line.segments} /></Text>
          ) : (
            <InlineText segments={line.segments} />
          )}
        </Text>
      );
    }

    case "list-item": {
      const indent = "  ".repeat(line.indent ?? 0);
      const bulletColor = line.indent === 0 ? ACCENT : (line.indent === 1 ? ACCENT_TERTIARY : TEXT_DIM);
      return (
        <Text>
          <Text>{indent}</Text>
          <Text color={bulletColor}>{BULLET} </Text>
          <InlineText segments={line.segments} />
        </Text>
      );
    }
    case "ordered-list-item": {
      const indent = "  ".repeat(line.indent ?? 0);
      return (
        <Text>
          <Text>{indent}</Text>
          <Text color={ACCENT}>{line.ordinal ?? 1}. </Text>
          <InlineText segments={line.segments} />
        </Text>
      );
    }

    case "table-header": {
      if (!line.cells) return <Text> </Text>;
      return <TableRow cells={line.cells} isHeader maxWidth={maxWidth} />;
    }
    case "table-separator": {
      return (
        <Text color={TEXT_DIM}>
          {repeat(SEPARATOR_THIN, Math.min(maxWidth, 60))}
        </Text>
      );
    }
    case "table-row": {
      if (!line.cells) return <Text> </Text>;
      return <TableRow cells={line.cells} isHeader={false} maxWidth={maxWidth} />;
    }

    case "hr":
      return (
        <Text color={TEXT_DIM}>
          {repeat(SEPARATOR_DOT + " ", Math.min(Math.floor(maxWidth / 2), 30))}
        </Text>
      );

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

export function InlineText({ segments }: InlineTextProps) {
  if (segments.length === 0) return <Text> </Text>;

  return (
    <Text>
      {segments.map((seg, i) => {
        switch (seg.kind) {
          case "bold":
            return <Text key={i} bold>{seg.text}</Text>;
          case "italic":
            return <Text key={i} italic color={TEXT_SECONDARY}>{seg.text}</Text>;
          case "bold-italic":
            return <Text key={i} bold italic>{seg.text}</Text>;
          case "code":
            return <Text key={i} color={CODE_COLOR}>{`\`${seg.text}\``}</Text>;
          case "strikethrough":
            return <Text key={i} strikethrough color={TEXT_MUTED}>{seg.text}</Text>;
          case "highlight":
            return <Text key={i} bold color={HIGHLIGHT_COLOR}>{seg.text}</Text>;
          case "link":
            return <Text key={i} color={LINK_COLOR} underline>{seg.text}</Text>;
          case "wiki-link":
            return <Text key={i} color={WIKILINK_COLOR} bold>{seg.text}</Text>;
          case "image":
            return <Text key={i} color={TEXT_MUTED} italic>[{seg.alt}]</Text>;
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
  isHeader: boolean;
  maxWidth: number;
}

function TableRow({ cells, isHeader, maxWidth }: TableRowProps) {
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
            <Text bold={isHeader} color={isHeader ? ACCENT : undefined}>
              {padded}
              {i < cells.length - 1 ? (
                <Text color={TEXT_DIM}>{VERTICAL_BAR}</Text>
              ) : null}
            </Text>
          </Box>
        );
      })}
    </Box>
  );
}
