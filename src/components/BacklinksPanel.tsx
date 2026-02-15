import React from "react";
import { Box, Text } from "ink";
import type { BacklinkEntry } from "../lib/backlinks.js";
import { ACCENT, ACCENT_TERTIARY, TEXT_MUTED, TEXT_DIM, SEPARATOR_THIN, repeat } from "../theme.js";

interface BacklinksPanelProps {
  backlinks: BacklinkEntry[];
  selectedIndex: number;
  width: number;
  height: number;
  noteName: string;
}

export function BacklinksPanel({
  backlinks,
  selectedIndex,
  width,
  height,
  noteName,
}: BacklinksPanelProps) {
  const maxVisible = height - 4;
  let scrollOffset = 0;
  if (selectedIndex >= maxVisible) {
    scrollOffset = selectedIndex - maxVisible + 1;
  }

  const visibleBacklinks = backlinks.slice(scrollOffset, scrollOffset + maxVisible);

  return (
    <Box flexDirection="column" width={width} height={height}>
      {/* Header */}
      <Box paddingX={2} height={1}>
        <Text color={ACCENT_TERTIARY} bold>{"\u21C4"} </Text>
        <Text bold>Backlinks</Text>
        <Text color={TEXT_DIM}>{"  "}{noteName}  ({backlinks.length})</Text>
      </Box>

      {/* Separator */}
      <Box paddingX={2} height={1}>
        <Text color={TEXT_DIM}>{repeat(SEPARATOR_THIN, Math.max(0, width - 4))}</Text>
      </Box>

      {backlinks.length === 0 ? (
        <Box paddingX={2}>
          <Text color={TEXT_MUTED} italic>No backlinks found</Text>
        </Box>
      ) : (
        <Box flexDirection="column" paddingX={2} flexGrow={1}>
          {visibleBacklinks.map((bl, i) => {
            const actualIndex = i + scrollOffset;
            const isSelected = actualIndex === selectedIndex;
            const maxCtxWidth = width - 8;
            const context =
              bl.context.length > maxCtxWidth
                ? bl.context.slice(0, maxCtxWidth - 1) + "\u2026"
                : bl.context;

            return (
              <Box key={`${bl.source.path}-${i}`} flexDirection="column">
                <Text color={isSelected ? ACCENT : undefined} bold={isSelected}>
                  {isSelected ? "\u25B8 " : "  "}
                  {bl.source.name}
                </Text>
                {context && (
                  <Text color={TEXT_MUTED}>
                    {"    "}{context}
                  </Text>
                )}
              </Box>
            );
          })}
        </Box>
      )}

      {/* Footer */}
      <Box paddingX={2} height={1}>
        <Text color={TEXT_DIM}>
          Enter:open  Esc:close
        </Text>
      </Box>
    </Box>
  );
}
