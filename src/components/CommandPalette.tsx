import React from "react";
import { Box, Text } from "ink";
import type { FuzzyResult } from "../lib/fuzzy.js";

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

  return (
    <Box
      flexDirection="column"
      width={Math.min(width - 4, 60)}
      borderStyle="round"
      borderColor="magenta"
    >
      {/* Input */}
      <Box paddingX={1}>
        <Text color="magenta" bold>
          {"> "}
        </Text>
        <Text>{query}</Text>
        <Text color="magenta">|</Text>
      </Box>

      {/* Commands */}
      <Box flexDirection="column" paddingX={1}>
        {visibleResults.map((result, i) => {
          const actualIndex = i + scrollOffset;
          const isSelected = actualIndex === selectedIndex;
          const cmd = result.item;

          return (
            <Box key={cmd.id} justifyContent="space-between">
              <Text
                bold={isSelected}
                inverse={isSelected}
                color={isSelected ? "cyan" : undefined}
              >
                {isSelected ? "> " : "  "}
                {cmd.label}
              </Text>
              <Box gap={1}>
                {cmd.shortcut && (
                  <Text dimColor color="yellow">
                    {cmd.shortcut}
                  </Text>
                )}
              </Box>
            </Box>
          );
        })}
      </Box>

      <Box paddingX={1}>
        <Text dimColor>
          Enter:run  Esc:close
        </Text>
      </Box>
    </Box>
  );
}
