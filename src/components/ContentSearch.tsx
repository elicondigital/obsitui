import React from "react";
import { Box, Text } from "ink";
import type { ContentSearchResult } from "../lib/cache.js";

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
  const maxVisible = height - 4;
  let scrollOffset = 0;
  if (selectedIndex >= maxVisible) {
    scrollOffset = selectedIndex - maxVisible + 1;
  }

  const visibleResults = results.slice(scrollOffset, scrollOffset + maxVisible);

  return (
    <Box
      flexDirection="column"
      width={width}
      height={height}
      borderStyle="round"
      borderColor="yellow"
    >
      {/* Search input */}
      <Box paddingX={1}>
        <Text color="yellow" bold>
          {"> "}
        </Text>
        <Text>{query}</Text>
        <Text color="yellow">|</Text>
        <Text dimColor>
          {" "}
          {results.length} file{results.length !== 1 ? "s" : ""} (content search)
        </Text>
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
              <Text
                inverse={isSelected}
                bold={isSelected}
                color={isSelected ? "cyan" : undefined}
              >
                {isSelected ? "> " : "  "}
                {note.name}
                <Text dimColor> ({matchCount} match{matchCount !== 1 ? "es" : ""})</Text>
              </Text>
              {firstMatch && (
                <Text dimColor>
                  {"    L"}{firstMatch.lineNumber}: {highlightMatch(firstMatch.line, query, width - 12)}
                </Text>
              )}
            </Box>
          );
        })}
      </Box>

      {/* Footer */}
      <Box paddingX={1} justifyContent="space-between">
        <Text dimColor>
          Enter:open  Ctrl+S:toggle name/content  Esc:close
        </Text>
        {results.length > maxVisible && (
          <Text dimColor>
            {scrollOffset + 1}-{Math.min(scrollOffset + maxVisible, results.length)}/{results.length}
          </Text>
        )}
      </Box>
    </Box>
  );
}

function highlightMatch(line: string, query: string, maxWidth: number): string {
  const truncated = line.length > maxWidth ? line.slice(0, maxWidth - 1) + "\u2026" : line;
  return truncated;
}
