import React from "react";
import { Box, Text } from "ink";
import { TEXT_MUTED, TEXT_DIM, SEPARATOR_THIN, repeat } from "../theme.js";

interface AISummaryPanelProps {
  noteName: string;
  summary: string;
  isLoading: boolean;
  width: number;
  height: number;
  scrollOffset: number;
}

export function AISummaryPanel({
  noteName,
  summary,
  isLoading,
  width,
  height,
  scrollOffset,
}: AISummaryPanelProps) {
  const maxW = width - 6;
  const lines = summary ? wrapText(summary, maxW) : [];
  const maxVisible = height - 4;
  const maxScroll = Math.max(0, lines.length - maxVisible);
  const clampedOffset = Math.min(scrollOffset, maxScroll);
  const visibleLines = lines.slice(clampedOffset, clampedOffset + maxVisible);
  const canScroll = lines.length > maxVisible;

  return (
    <Box flexDirection="column" width={width} height={height}>
      <Box paddingX={2} height={1}>
        <Text color="#818cf8" bold>{"\u2726"} </Text>
        <Text bold>Summary</Text>
        <Text color={TEXT_DIM}>{"  "}{noteName}</Text>
      </Box>

      <Box paddingX={2} height={1}>
        <Text color={TEXT_DIM}>{repeat(SEPARATOR_THIN, Math.max(0, width - 4))}</Text>
      </Box>

      <Box flexDirection="column" paddingX={2} flexGrow={1}>
        {isLoading ? (
          <Text color="#818cf8" italic>{"\u25CF"} Generating summary...</Text>
        ) : summary ? (
          visibleLines.map((line, i) => (
            <Text key={i}>{line}</Text>
          ))
        ) : (
          <Text color={TEXT_MUTED} italic>No summary available</Text>
        )}
      </Box>

      <Box paddingX={2} height={1} justifyContent="space-between">
        <Text color={TEXT_DIM}>
          j/k:scroll  Esc:close
        </Text>
        {canScroll && (
          <Text color={TEXT_DIM}>
            {clampedOffset + 1}-{Math.min(clampedOffset + maxVisible, lines.length)}/{lines.length}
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
