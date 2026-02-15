import React from "react";
import { Box, Text } from "ink";
import type { ContentSearchResult } from "../lib/cache.js";
import { ACCENT, ACCENT_SECONDARY, TEXT_MUTED, SEPARATOR_THIN } from "../theme.js";

interface ContentSearchProps {
  query: string;
  results: ContentSearchResult[];
  selectedIndex: number;
  width: number;
  height: number;
}

export function ContentSearch({
  query,
  results,
  selectedIndex,
  width,
  height,
}: ContentSearchProps) {
  // Each result takes 2 lines (name + context), so divide available space accordingly
  // height includes border (2 lines top+bottom), header (1), separator (1), footer (1) = 5 lines of chrome
  const availableLines = height - 5;
  const linesPerItem = 2;
  const maxVisible = Math.max(1, Math.floor(availableLines / linesPerItem));
  let scrollOffset = 0;
  if (selectedIndex >= maxVisible) {
    scrollOffset = selectedIndex - maxVisible + 1;
  }

  const visibleResults = results.slice(scrollOffset, scrollOffset + maxVisible);
  // Inner width: total width - border (2) - paddingX (2)
  const innerWidth = width - 4;

  return (
    <Box
      flexDirection="column"
      width={width}
      height={height}
      borderStyle="round"
      borderColor={ACCENT}
    >
      {/* Search input */}
      <Box paddingX={1} height={1}>
        <Text color={ACCENT} bold>
          {"\u25B8 "}
        </Text>
        <Text>{query}</Text>
        <Text color={ACCENT}>{"\u2588"}</Text>
        <Box flexGrow={1} />
        <Text color={TEXT_MUTED}>
          {results.length} file{results.length !== 1 ? "s" : ""}  (content)
        </Text>
      </Box>

      {/* Separator */}
      <Box paddingX={1} height={1}>
        <Text color={TEXT_MUTED}>{SEPARATOR_THIN.repeat(Math.max(0, innerWidth))}</Text>
      </Box>

      {/* Results */}
      <Box flexDirection="column" paddingX={1} flexGrow={1}>
        {visibleResults.map((result, i) => {
          const actualIndex = i + scrollOffset;
          const isSelected = actualIndex === selectedIndex;
          const note = result.note;
          const matchCount = result.matches.length;
          const firstMatch = result.matches[0];

          return (
            <Box key={note.path} flexDirection="column">
              <Text color={isSelected ? ACCENT : undefined} bold={isSelected}>
                {isSelected ? "\u25B8 " : "  "}
                {truncateMatch(note.name, innerWidth - 18)}
                <Text color={TEXT_MUTED}> ({matchCount} match{matchCount !== 1 ? "es" : ""})</Text>
              </Text>
              {firstMatch && (
                <Text color={TEXT_MUTED}>
                  {"    "}{firstMatch.lineNumber}: {truncateMatch(firstMatch.line, innerWidth - 10)}
                </Text>
              )}
            </Box>
          );
        })}
      </Box>

      {/* Footer */}
      <Box paddingX={1} height={1} justifyContent="space-between">
        <Text color={TEXT_MUTED}>
          Enter open  ^S name search  Esc close
        </Text>
        {results.length > maxVisible && (
          <Text color={TEXT_MUTED}>
            {scrollOffset + 1}-{Math.min(scrollOffset + maxVisible, results.length)}/{results.length}
          </Text>
        )}
      </Box>
    </Box>
  );
}

function truncateMatch(line: string, maxWidth: number): string {
  return line.length > maxWidth ? line.slice(0, maxWidth - 1) + "\u2026" : line;
}
