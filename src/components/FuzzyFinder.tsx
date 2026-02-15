import React from "react";
import { Box, Text } from "ink";
import type { VaultNote } from "../lib/vault.js";
import type { FuzzyResult } from "../lib/fuzzy.js";
import { ACCENT, ACCENT_SECONDARY, ACCENT_TERTIARY, TEXT_MUTED, TEXT_DIM, SEPARATOR_THIN, ICON_CURSOR, repeat } from "../theme.js";

interface FuzzyFinderProps {
  query: string;
  results: FuzzyResult<VaultNote>[];
  selectedIndex: number;
  width: number;
  height: number;
  searchMode?: "name" | "content" | "semantic";
}

const MODE_LABELS: Record<string, { label: string; color: string }> = {
  name: { label: "NAME", color: ACCENT },
  content: { label: "CONTENT", color: ACCENT_SECONDARY },
  semantic: { label: "SEMANTIC", color: ACCENT_TERTIARY },
};

export function FuzzyFinder({
  query,
  results,
  selectedIndex,
  width,
  height,
  searchMode = "name",
}: FuzzyFinderProps) {
  const maxVisible = height - 4;
  let scrollOffset = 0;
  if (selectedIndex >= maxVisible) {
    scrollOffset = selectedIndex - maxVisible + 1;
  }

  const visibleResults = results.slice(scrollOffset, scrollOffset + maxVisible);
  const modeInfo = MODE_LABELS[searchMode] ?? MODE_LABELS.name!;
  const nextMode = searchMode === "name" ? "content" : searchMode === "content" ? "semantic" : "name";

  return (
    <Box
      flexDirection="column"
      width={width}
      height={height}
      borderStyle="round"
      borderColor={modeInfo.color}
    >
      {/* Search input */}
      <Box paddingX={1} height={1}>
        <Text backgroundColor={modeInfo.color} color="#1f2937" bold>
          {` ${modeInfo.label} `}
        </Text>
        <Text> </Text>
        <Text>{query}</Text>
        <Text color={modeInfo.color}>{ICON_CURSOR}</Text>
        <Box flexGrow={1} />
        <Text color={TEXT_DIM}>
          {results.length} {searchMode === "content" ? "files" : searchMode === "semantic" ? "matches" : "notes"}
        </Text>
      </Box>

      {/* Separator */}
      <Box paddingX={1} height={1}>
        <Text color={TEXT_DIM}>{repeat(SEPARATOR_THIN, Math.max(0, width - 4))}</Text>
      </Box>

      {/* Results */}
      <Box flexDirection="column" paddingX={1} flexGrow={1}>
        {visibleResults.map((result, i) => {
          const actualIndex = i + scrollOffset;
          const isSelected = actualIndex === selectedIndex;
          const note = result.item;

          return (
            <Box key={note.path}>
              <Text color={isSelected ? modeInfo.color : undefined} bold={isSelected}>
                {isSelected ? "\u25B8 " : "  "}
              </Text>
              <Text color={isSelected ? modeInfo.color : undefined} bold={isSelected}>
                <HighlightedText
                  text={note.name}
                  matches={result.matches}
                  isSelected={isSelected}
                  highlightColor={ACCENT_SECONDARY}
                />
              </Text>
              {note.relativePath !== note.name + ".md" && (
                <Text color={TEXT_DIM}>
                  {"  "}{note.relativePath}
                </Text>
              )}
            </Box>
          );
        })}
      </Box>

      {/* Footer */}
      <Box paddingX={1} height={1} justifyContent="space-between">
        <Text color={TEXT_DIM}>
          Enter:open  ^S:{nextMode}  Esc:close
        </Text>
        {results.length > maxVisible && (
          <Text color={TEXT_DIM}>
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
  highlightColor: string;
}

function HighlightedText({ text, matches, isSelected, highlightColor }: HighlightedTextProps) {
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
          <Text key={`m${i}`} color={highlightColor} bold underline>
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
        <Text key="mlast" color={highlightColor} bold underline>
          {current}
        </Text>
      ) : (
        <Text key="tlast">{current}</Text>
      ),
    );
  }

  return <>{parts}</>;
}
