import React, { useMemo } from "react";
import { Box, Text } from "ink";
import type { ChatEntry } from "../lib/ai/chat-history.js";
import type { VaultNote } from "../lib/vault.js";
import { parseInline, wordWrapSegments, type InlineSegment } from "../lib/markdown.js";
import { printable, wrapCells } from "../lib/text.js";
import { InlineText } from "./NoteView.js";
import {
  ACCENT, ACCENT_SECONDARY, BULLET, CODE_COLOR, COLOR_ERROR, ICON_CURSOR,
  SEPARATOR_THIN, TEXT_DIM, TEXT_MUTED, repeat,
} from "../theme.js";

const AI_COLOR = "#818cf8";

interface AIChatPanelProps {
  messages: ChatEntry[];
  currentInput: string;
  isStreaming: boolean;
  streamingText: string;
  /** What the AI is doing right now */
  status: string;
  /** Proposed changes waiting for review */
  pendingCount: number;
  sources: VaultNote[];
  width: number;
  height: number;
  /** null = auto-scroll to bottom, number = manual offset from top */
  scrollOffset: number | null;
  focused: boolean;
}

interface ChatRow {
  text: string;
  segments?: InlineSegment[];
  color?: string;
  bold?: boolean;
}

/** Light markdown for replies: headings, bullets, code blocks and inline styles. */
function replyRows(content: string, width: number): ChatRow[] {
  const rows: ChatRow[] = [];
  let inCode = false;
  for (const raw of content.split("\n")) {
    const line = printable(raw);
    if (/^\s*(```|~~~)/.test(line)) {
      inCode = !inCode;
      continue;
    }
    if (inCode) {
      rows.push(...wrapCells(line, width - 2).map((text) => ({ text: `  ${text}`, color: CODE_COLOR })));
      continue;
    }
    if (!line.trim()) {
      rows.push({ text: "" });
      continue;
    }
    const heading = line.match(/^#{1,6}\s+(.*)/);
    if (heading) {
      rows.push(...wrapCells(heading[1]!, width).map((text) => ({ text, bold: true, color: ACCENT })));
      continue;
    }
    const [, indent, marker, rest] = line.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)/) ?? [];
    const lead = marker === undefined ? "" : `${indent}${/\d/.test(marker) ? marker : BULLET} `;
    wordWrapSegments(parseInline(rest ?? line), Math.max(10, width - lead.length)).forEach((segments, i) => {
      rows.push({ text: i === 0 ? lead : " ".repeat(lead.length), segments });
    });
  }
  return rows;
}

function entryRows(entry: ChatEntry, width: number): ChatRow[] {
  if (entry.role === "system") return [];
  if (entry.role === "assistant") return [...replyRows(entry.content.trim(), width), { text: "" }];
  if (entry.role === "activity") {
    const color = entry.isError ? COLOR_ERROR : TEXT_MUTED;
    return wrapCells(printable(entry.content), width - 2).map((text, i) => ({ text: `${i === 0 ? "·" : " "} ${text}`, color }));
  }
  const rows = entry.content.split("\n").flatMap((l) => wrapCells(printable(l), width - 2));
  return [{ text: "" }, ...rows.map((text, i) => ({ text: `${i === 0 ? "›" : " "} ${text}`, color: ACCENT, bold: true })), { text: "" }];
}

export function AIChatPanel({
  messages, currentInput, isStreaming, streamingText, status, pendingCount, sources, width, height,
  scrollOffset: manualScrollOffset, focused,
}: AIChatPanelProps) {
  const extraRows = (sources.length > 0 ? 1 : 0) + (pendingCount > 0 ? 1 : 0);
  const maxContentHeight = Math.max(1, height - 4 - extraRows); // header, separator, input, footer
  const maxW = Math.max(12, width - 6);

  const history = useMemo(() => messages.flatMap((m, i) => {
    const rows = entryRows(m, maxW);
    return m.role === "assistant" && messages[i - 1]?.role === "activity" ? [{ text: "" }, ...rows] : rows;
  }), [messages, maxW]);
  const gap: ChatRow[] = messages.at(-1)?.role === "activity" ? [{ text: "" }] : [];
  const rows = isStreaming && streamingText ? [...history, ...gap, ...replyRows(streamingText, maxW)] : history;

  // Scroll: null = auto-scroll to bottom, number = manual offset
  const bottom = Math.max(0, rows.length - maxContentHeight);
  const offset = manualScrollOffset === null ? bottom : Math.min(manualScrollOffset, bottom);
  const visible = rows.slice(offset, offset + maxContentHeight);

  return (
    <Box flexDirection="column" width={width} height={height}>
      <Box paddingX={2} height={1} justifyContent="space-between">
        <Text bold={focused} color={focused ? undefined : TEXT_MUTED}><Text color={focused ? AI_COLOR : TEXT_DIM}>{"\u2726"} </Text>Ask your vault</Text>
        {isStreaming && <Text color={AI_COLOR} bold>{"\u25CF"} {status || "working"}</Text>}
      </Box>
      <Box paddingX={2} height={1}>
        <Text color={TEXT_DIM}>{repeat(SEPARATOR_THIN, width - 4)}</Text>
      </Box>

      <Box flexDirection="column" paddingX={2} height={maxContentHeight}>
        {rows.length === 0 && !isStreaming ? (
          <>
            <Text color={TEXT_MUTED}>Ask about your notes, or ask for changes to them. For example:</Text>
            <Text color={TEXT_MUTED}>  What did I decide about pricing last month?</Text>
            <Text color={TEXT_MUTED}>  Turn this week's daily notes into a project update</Text>
            <Text color={TEXT_MUTED}>  Rename "Bob" to "Bob Lee" and fix every link</Text>
            <Text> </Text>
            <Text color={TEXT_MUTED}>Changes are shown as a diff first. Nothing is saved until you apply it.</Text>
          </>
        ) : (
          visible.map((row, i) => (
            <Text key={offset + i} color={row.color} bold={row.bold} wrap="truncate">
              {row.text || (row.segments ? "" : " ")}
              {row.segments && <InlineText segments={row.segments} />}
            </Text>
          ))
        )}
      </Box>

      {sources.length > 0 && (
        <Box paddingX={2} height={1}>
          <Text color={TEXT_MUTED} wrap="truncate">Sources: {sources.map((s) => s.name).join(", ")}</Text>
        </Box>
      )}
      {pendingCount > 0 && (
        <Box paddingX={2} height={1}>
          <Text color={ACCENT_SECONDARY} bold>
            {pendingCount} proposed change{pendingCount === 1 ? "" : "s"}, not saved yet. Tab to review
          </Text>
        </Box>
      )}

      <Box paddingX={2} height={1}>
        <Text wrap="truncate-start">
          <Text color={AI_COLOR} bold>{"\u25B8 "}</Text>
          {currentInput}
          {focused && <Text color={AI_COLOR}>{ICON_CURSOR}</Text>}
        </Text>
      </Box>
      <Box paddingX={2} height={1} justifyContent="space-between">
        <Text color={TEXT_DIM} wrap="truncate">
          {!focused ? "^Y:chat" : isStreaming ? "Esc:stop  ^W w:note  ^U/D:scroll" : "Enter:send  Tab:review  ^W w:note  ^N:new  Esc:close"}
        </Text>
        {offset < bottom && <Text color={ACCENT_SECONDARY} bold>{"\u2191"} scrolled up</Text>}
      </Box>
    </Box>
  );
}
