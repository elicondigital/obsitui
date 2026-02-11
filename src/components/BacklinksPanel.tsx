import React from "react";
import { Box, Text } from "ink";
import type { BacklinkEntry } from "../lib/backlinks.js";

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
  const maxVisible = height - 3;
  let scrollOffset = 0;
  if (selectedIndex >= maxVisible) {
    scrollOffset = selectedIndex - maxVisible + 1;
  }

  const visibleBacklinks = backlinks.slice(scrollOffset, scrollOffset + maxVisible);

  return (
    <Box
      flexDirection="column"
      width={width}
      height={height}
      borderStyle="single"
      borderColor="magenta"
    >
      <Box paddingX={1}>
        <Text bold color="magenta">
          Backlinks to {noteName}
        </Text>
        <Text dimColor> ({backlinks.length})</Text>
      </Box>

      {backlinks.length === 0 ? (
        <Box paddingX={1}>
          <Text dimColor>No backlinks found</Text>
        </Box>
      ) : (
        <Box flexDirection="column" paddingX={1} flexGrow={1}>
          {visibleBacklinks.map((bl, i) => {
            const actualIndex = i + scrollOffset;
            const isSelected = actualIndex === selectedIndex;
            const maxCtxWidth = width - 6;
            const context =
              bl.context.length > maxCtxWidth
                ? bl.context.slice(0, maxCtxWidth - 1) + "…"
                : bl.context;

            return (
              <Box key={`${bl.source.path}-${i}`} flexDirection="column">
                <Text
                  bold={isSelected}
                  inverse={isSelected}
                  color={isSelected ? "cyan" : "white"}
                >
                  {isSelected ? "> " : "  "}
                  {bl.source.name}
                </Text>
                {context && (
                  <Text dimColor>
                    {"    "}{context}
                  </Text>
                )}
              </Box>
            );
          })}
        </Box>
      )}

      <Box paddingX={1}>
        <Text dimColor>
          Enter:open  Esc:close
        </Text>
      </Box>
    </Box>
  );
}
