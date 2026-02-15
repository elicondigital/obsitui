import React, { useRef, useEffect } from "react";
import { Box, Text } from "ink";
import type { EditorState } from "../lib/editor.js";
import { getVisualRange } from "../lib/editor.js";
import { ACCENT, ACCENT_SECONDARY, TEXT_MUTED, TEXT_DIM, TEXT_SECONDARY, SEPARATOR_THIN, repeat } from "../theme.js";

interface EditorViewProps {
  state: EditorState;
  noteName: string;
  width: number;
  height: number;
  commandLine?: string | null;
}

const MODE_LABELS = {
  normal: "NORMAL",
  insert: "INSERT",
  visual: "VISUAL",
} as const;

const MODE_COLORS = {
  normal: "#a78bfa",   // violet
  insert: "#34d399",   // emerald
  visual: "#fbbf24",   // amber
} as const;

export function EditorView({ state, noteName, width, height, commandLine }: EditorViewProps) {
  const { lines, cursor, dirty, vimMode, pendingOp, count, statusMsg } = state;
  const lineNumberWidth = Math.max(3, String(lines.length).length + 1);
  const contentWidth = width - lineNumberWidth - 4;

  const headerHeight = 2;
  const footerHeight = 1;
  const viewableHeight = height - headerHeight - footerHeight;

  // Persistent scroll offset via ref
  const scrollRef = useRef(0);
  // Adjust scroll to keep cursor in view
  if (cursor.line >= scrollRef.current + viewableHeight) {
    scrollRef.current = cursor.line - viewableHeight + 1;
  }
  if (cursor.line < scrollRef.current) {
    scrollRef.current = cursor.line;
  }
  const scrollOffset = scrollRef.current;

  const visibleLines = lines.slice(scrollOffset, scrollOffset + viewableHeight);

  // Visual mode selection range
  const visualRange = vimMode === "visual" ? getVisualRange(state) : null;

  const modeColor = MODE_COLORS[vimMode];

  // Build status line right side
  const countStr = count > 0 ? String(count) : "";
  const opStr = pendingOp ? pendingOp : "";
  const pending = countStr + opStr;

  return (
    <Box flexDirection="column" width={width} height={height}>
      {/* Header */}
      <Box paddingX={2} height={1} justifyContent="space-between">
        <Box>
          {/* Vim mode badge */}
          <Text backgroundColor={modeColor} color="#1f2937" bold>
            {` ${MODE_LABELS[vimMode]} `}
          </Text>
          <Text color="#f472b6" bold> {"\u270E"} </Text>
          <Text bold>{noteName}</Text>
          {dirty && <Text color="#fbbf24"> [+]</Text>}
        </Box>
        <Box>
          {pending && <Text color={ACCENT_SECONDARY} bold>{pending} </Text>}
          <Text color={TEXT_DIM}>
            Ln {cursor.line + 1}, Col {cursor.col + 1}
          </Text>
        </Box>
      </Box>

      {/* Separator */}
      <Box paddingX={2} height={1}>
        <Text color={TEXT_DIM}>{repeat(SEPARATOR_THIN, Math.max(0, width - 4))}</Text>
      </Box>

      {/* Content */}
      <Box flexDirection="column" paddingX={1} flexGrow={1}>
        {visibleLines.map((line, viewIdx) => {
          const lineNum = scrollOffset + viewIdx;
          const isCursorLine = lineNum === cursor.line;

          return (
            <Box key={lineNum} height={1}>
              {/* Line number */}
              <Box width={lineNumberWidth}>
                <Text color={isCursorLine ? ACCENT : TEXT_DIM}>
                  {String(lineNum + 1).padStart(lineNumberWidth - 1, " ")}{" "}
                </Text>
              </Box>
              {/* Gutter */}
              <Text color={isCursorLine ? ACCENT : TEXT_DIM}>
                {isCursorLine ? "\u2502" : " "}
              </Text>
              {/* Line content */}
              <Box flexGrow={1}>
                {renderLine(line, lineNum, cursor, vimMode, visualRange, contentWidth)}
              </Box>
            </Box>
          );
        })}
      </Box>

      {/* Footer */}
      <Box paddingX={2} height={1} justifyContent="space-between">
        {commandLine != null ? (
          <Text>
            <Text color={ACCENT} bold>:</Text>
            <Text color="#e2e8f0">{commandLine}</Text>
            <Text color={ACCENT}>{"█"}</Text>
          </Text>
        ) : (
          <Text color={TEXT_DIM}>
            {statusMsg || (vimMode === "insert"
              ? "type:insert  Esc:normal"
              : vimMode === "visual"
              ? "d:del  c:change  y:yank  Esc:normal"
              : "i:insert  v:visual  d/c/y:ops  w/b/e:word  ::cmd  Esc:save+exit")}
          </Text>
        )}
        <Text color={TEXT_DIM}>
          {lines.length}L
        </Text>
      </Box>
    </Box>
  );
}

interface VisualRangeType {
  start: { line: number; col: number };
  end: { line: number; col: number };
}

function isInVisualRange(lineNum: number, col: number, range: VisualRangeType | null): boolean {
  if (!range) return false;
  const { start, end } = range;
  if (lineNum < start.line || lineNum > end.line) return false;
  if (lineNum === start.line && lineNum === end.line) {
    return col >= start.col && col < end.col;
  }
  if (lineNum === start.line) return col >= start.col;
  if (lineNum === end.line) return col < end.col;
  return true;
}

function renderLine(
  line: string,
  lineNum: number,
  cursor: { line: number; col: number },
  vimMode: string,
  visualRange: VisualRangeType | null,
  maxWidth: number,
): React.ReactNode {
  const isCursorLine = lineNum === cursor.line;

  // Handle horizontal scrolling
  let displayStart = 0;
  if (isCursorLine && cursor.col >= maxWidth) {
    displayStart = cursor.col - maxWidth + 10;
  }
  const displayLine = line.slice(displayStart);
  const displayCursorCol = cursor.col - displayStart;

  // Truncate for display
  const truncated = displayLine.length > maxWidth
    ? displayLine.slice(0, maxWidth)
    : displayLine;

  // If visual mode, render with selection highlighting
  if (visualRange) {
    const parts: React.ReactNode[] = [];
    for (let i = 0; i <= truncated.length; i++) {
      const absCol = displayStart + i;
      const ch = truncated[i] ?? (isCursorLine && absCol === cursor.col ? " " : null);
      if (ch === null) break;

      const isCursor = isCursorLine && absCol === cursor.col;
      const isSelected = isInVisualRange(lineNum, absCol, visualRange);

      if (isCursor) {
        parts.push(
          <Text key={i} backgroundColor="#f472b6" color="#1f2937" bold>{ch}</Text>
        );
      } else if (isSelected) {
        parts.push(
          <Text key={i} backgroundColor="#fbbf24" color="#1f2937">{ch}</Text>
        );
      } else {
        parts.push(
          <Text key={i} color={isCursorLine ? "#e2e8f0" : TEXT_SECONDARY}>{ch}</Text>
        );
      }
    }
    return <>{parts}</>;
  }

  // Normal/insert rendering
  if (!isCursorLine) {
    return (
      <Text color={TEXT_SECONDARY}>
        {truncated.length > maxWidth ? truncated.slice(0, maxWidth - 1) + "\u2026" : truncated}
      </Text>
    );
  }

  // Cursor line — render with block cursor
  const before = truncated.slice(0, displayCursorCol);
  const cursorChar = truncated[displayCursorCol] ?? " ";
  const after = truncated.slice(displayCursorCol + 1);
  const maxAfter = Math.max(0, maxWidth - before.length - 1);

  // Block cursor for normal/visual, line cursor for insert
  const cursorBg = vimMode === "insert" ? "#34d399" : "#f472b6";

  return (
    <>
      <Text color="#e2e8f0">{before}</Text>
      <Text backgroundColor={cursorBg} color="#1f2937" bold>{cursorChar}</Text>
      <Text color="#e2e8f0">
        {after.length > maxAfter ? after.slice(0, maxAfter - 1) + "\u2026" : after}
      </Text>
    </>
  );
}
