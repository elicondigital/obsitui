import React from "react";
import { Box, Text } from "ink";
import type { ChatMessage } from "../lib/ai/provider.js";
import type { VaultNote } from "../lib/vault.js";
import { ACCENT, ACCENT_SECONDARY, TEXT_MUTED, TEXT_DIM, SEPARATOR_THIN, ICON_CURSOR, repeat } from "../theme.js";

interface AIChatPanelProps {
  messages: ChatMessage[];
  currentInput: string;
  isStreaming: boolean;
  streamingText: string;
  sources: VaultNote[];
  width: number;
  height: number;
  /** null = auto-scroll to bottom, number = manual offset from top */
  scrollOffset: number | null;
}

export function AIChatPanel({
  messages,
  currentInput,
  isStreaming,
  streamingText,
  sources,
  width,
  height,
  scrollOffset: manualScrollOffset,
}: AIChatPanelProps) {
  const sourcesHeight = sources.length > 0 ? 1 : 0;
  const maxContentHeight = height - 4 - sourcesHeight; // header + separator + input + footer (+ sources if any)
  const maxW = width - 6;

  // Build display lines from messages
  const displayLines: Array<{ role: "user" | "assistant" | "system"; text: string }> = [];
  for (const msg of messages) {
    if (msg.role === "system") continue;
    const lines = wrapText(msg.content, maxW);
    for (const line of lines) {
      displayLines.push({ role: msg.role, text: line });
    }
    displayLines.push({ role: msg.role, text: "" }); // spacer
  }

  // Add streaming text if active
  if (isStreaming && streamingText) {
    const lines = wrapText(streamingText, maxW);
    for (const line of lines) {
      displayLines.push({ role: "assistant", text: line });
    }
  }

  // Scroll: null = auto-scroll to bottom, number = manual offset
  const autoOffset = Math.max(0, displayLines.length - maxContentHeight);
  const maxScroll = Math.max(0, displayLines.length - maxContentHeight);
  const effectiveOffset = manualScrollOffset === null
    ? autoOffset
    : Math.min(manualScrollOffset, maxScroll);
  const visibleLines = displayLines.slice(effectiveOffset, effectiveOffset + maxContentHeight);
  const isScrolledUp = manualScrollOffset !== null && effectiveOffset < autoOffset;

  return (
    <Box flexDirection="column" width={width} height={height}>
      {/* Header */}
      <Box paddingX={2} height={1} justifyContent="space-between">
        <Box>
          <Text color="#818cf8" bold>{"\u2726"} </Text>
          <Text bold>Ask your vault</Text>
        </Box>
        <Box gap={2}>
          {sources.length > 0 && (
            <Text color={TEXT_DIM}>
              {sources.length} source{sources.length !== 1 ? "s" : ""}
            </Text>
          )}
          {isStreaming && <Text color="#818cf8" bold>{"\u25CF"} streaming</Text>}
        </Box>
      </Box>

      {/* Separator */}
      <Box paddingX={2} height={1}>
        <Text color={TEXT_DIM}>{repeat(SEPARATOR_THIN, Math.max(0, width - 4))}</Text>
      </Box>

      {/* Messages */}
      <Box flexDirection="column" paddingX={2} flexGrow={1}>
        {visibleLines.length === 0 && !isStreaming ? (
          <Box flexDirection="column">
            <Text color={TEXT_MUTED} italic>Ask a question about your notes...</Text>
            <Text> </Text>
            <Text color={TEXT_MUTED}>Your vault is used as context (RAG).</Text>
            <Text color={TEXT_MUTED}>Referenced notes are cited with [[links]].</Text>
          </Box>
        ) : (
          visibleLines.map((line, i) => {
            if (line.text === "") return <Text key={i}> </Text>;
            if (line.role === "user") {
              return (
                <Text key={i} color={ACCENT} bold>
                  {line.text}
                </Text>
              );
            }
            return <Text key={i}>{line.text}</Text>;
          })
        )}
      </Box>

      {/* Sources bar */}
      {sources.length > 0 && (
        <Box paddingX={2} height={1}>
          <Text color={TEXT_MUTED}>
            Sources: {sources.map((s) => s.name).join(", ")}
          </Text>
        </Box>
      )}

      {/* Input */}
      <Box paddingX={2} height={1}>
        <Text color="#818cf8" bold>{"\u25B8 "}</Text>
        <Text>{currentInput}</Text>
        <Text color="#818cf8">{ICON_CURSOR}</Text>
      </Box>

      {/* Footer */}
      <Box paddingX={2} height={1} justifyContent="space-between">
        <Text color={TEXT_DIM}>
          Enter:send  ^U/D:scroll  ^N:new  ^W:delete  Esc:close
        </Text>
        {isScrolledUp && (
          <Text color={ACCENT_SECONDARY} bold>
            {"\u2191"} scrolled up
          </Text>
        )}
      </Box>
    </Box>
  );
}

function wrapText(text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    if (paragraph.length <= maxWidth) {
      lines.push(paragraph);
      continue;
    }
    const words = paragraph.split(/(\s+)/);
    let current = "";
    for (const word of words) {
      if (current.length + word.length > maxWidth && current.trim()) {
        lines.push(current);
        current = word.trimStart();
      } else {
        current += word;
      }
    }
    if (current.trim()) lines.push(current);
  }
  return lines.length > 0 ? lines : [""];
}
