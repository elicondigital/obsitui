import React from "react";
import { Box, Text } from "ink";
import type { VaultNote } from "../lib/vault.js";
import type { FuzzyResult } from "../lib/fuzzy.js";

interface FuzzyFinderProps {
  query: string;
  results: FuzzyResult<VaultNote>[];
  selectedIndex: number;
  width: number;
  height: number;
  /** "name" or "content" search mode */
  searchMode?: "name" | "content";
}

export function FuzzyFinder({
  query,
  results,
  selectedIndex,
  width,
  height,
  searchMode = "name",
}: FuzzyFinderProps) {
  const maxVisible = height - 4; // header + input + border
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
          {results.length} result{results.length !== 1 ? "s" : ""}
          {" "}
          ({searchMode === "content" ? "content" : "name"})
        </Text>
      </Box>

      {/* Results */}
      <Box flexDirection="column" paddingX={1} flexGrow={1}>
        {visibleResults.map((result, i) => {
          const actualIndex = i + scrollOffset;
          const isSelected = actualIndex === selectedIndex;
          const note = result.item;

          return (
            <Box key={note.path}>
              <Text
                inverse={isSelected}
                bold={isSelected}
                color={isSelected ? "cyan" : undefined}
              >
                {isSelected ? "> " : "  "}
              </Text>
              <Text
                inverse={isSelected}
                bold={isSelected}
                color={isSelected ? "cyan" : undefined}
              >
                <HighlightedText
                  text={note.name}
                  matches={result.matches}
                  isSelected={isSelected}
                />
              </Text>
              <Text inverse={isSelected} dimColor={!isSelected}>
                {" "}
                {note.relativePath !== note.name + ".md" ? note.relativePath : ""}
              </Text>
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

interface HighlightedTextProps {
  text: string;
  matches: number[];
  isSelected: boolean;
}

function HighlightedText({ text, matches, isSelected }: HighlightedTextProps) {
  if (matches.length === 0) {
    return <Text>{text}</Text>;
  }

  const matchSet = new Set(matches);
  const parts: React.ReactNode[] = [];
  let current = "";
  let currentIsMatch = false;

  for (let i = 0; i < text.length; i++) {
    const isMatch = matchSet.has(i);
    if (isMatch !== currentIsMatch && current) {
      parts.push(
        currentIsMatch ? (
          <Text key={`m${i}`} color="yellow" bold underline>
            {current}
          </Text>
        ) : (
          <Text key={`t${i}`}>{current}</Text>
        ),
      );
      current = "";
    }
    current += text[i];
    currentIsMatch = isMatch;
  }

  if (current) {
    parts.push(
      currentIsMatch ? (
        <Text key="mlast" color="yellow" bold underline>
          {current}
        </Text>
      ) : (
        <Text key="tlast">{current}</Text>
      ),
    );
  }

  return <>{parts}</>;
}
