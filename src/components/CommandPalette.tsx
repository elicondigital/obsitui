import React from "react";
import { Box, Text } from "ink";
import type { FuzzyResult } from "../lib/fuzzy.js";
import { ACCENT, ACCENT_SECONDARY, TEXT_MUTED, TEXT_DIM, SEPARATOR_THIN, ICON_CURSOR, repeat } from "../theme.js";

export interface Command {
  id: string;
  label: string;
  shortcut?: string;
  description: string;
}

interface CommandPaletteProps {
  query: string;
  results: FuzzyResult<Command>[];
  selectedIndex: number;
  width: number;
  height: number;
}

export function CommandPalette({
  query,
  results,
  selectedIndex,
  width,
  height,
}: CommandPaletteProps) {
  const maxVisible = Math.min(height - 4, 15);
  let scrollOffset = 0;
  if (selectedIndex >= maxVisible) {
    scrollOffset = selectedIndex - maxVisible + 1;
  }

  const visibleResults = results.slice(scrollOffset, scrollOffset + maxVisible);
  const paletteWidth = Math.min(width - 4, 56);

  return (
    <Box
      flexDirection="column"
      width={paletteWidth}
      borderStyle="round"
      borderColor={ACCENT}
    >
      {/* Input */}
      <Box paddingX={1} height={1}>
        <Text color={ACCENT_SECONDARY} bold>
          {"\u2318 "}
        </Text>
        <Text>{query}</Text>
        <Text color={ACCENT}>{ICON_CURSOR}</Text>
      </Box>

      {/* Separator */}
      <Box paddingX={1} height={1}>
        <Text color={TEXT_DIM}>{repeat(SEPARATOR_THIN, Math.max(0, paletteWidth - 4))}</Text>
      </Box>

      {/* Commands */}
      <Box flexDirection="column" paddingX={1}>
        {visibleResults.map((result, i) => {
          const actualIndex = i + scrollOffset;
          const isSelected = actualIndex === selectedIndex;
          const cmd = result.item;

          return (
            <Box key={cmd.id} justifyContent="space-between">
              <Text color={isSelected ? ACCENT : undefined} bold={isSelected}>
                {isSelected ? "\u25B8 " : "  "}
                {cmd.label}
              </Text>
              {cmd.shortcut && (
                <Text color={isSelected ? ACCENT_SECONDARY : TEXT_DIM}>
                  {cmd.shortcut}
                </Text>
              )}
            </Box>
          );
        })}
      </Box>

      {/* Footer */}
      <Box paddingX={1} height={1}>
        <Text color={TEXT_DIM}>
          Enter:run  Esc:close
        </Text>
      </Box>
    </Box>
  );
}
