import React from "react";
import { Box, Text } from "ink";
import type { VaultNote } from "../lib/vault.js";
import { ACCENT, TEXT_MUTED, TEXT_DIM, SEPARATOR_THIN, repeat } from "../theme.js";

interface BookmarksPanelProps {
  bookmarks: VaultNote[];
  selectedIndex: number;
  width: number;
  height: number;
}

export function BookmarksPanel({
  bookmarks,
  selectedIndex,
  width,
  height,
}: BookmarksPanelProps) {
  const maxVisible = height - 4;
  let scrollOffset = 0;
  if (selectedIndex >= maxVisible) {
    scrollOffset = selectedIndex - maxVisible + 1;
  }

  const visible = bookmarks.slice(scrollOffset, scrollOffset + maxVisible);

  return (
    <Box flexDirection="column" width={width} height={height}>
      {/* Header */}
      <Box paddingX={2} height={1}>
        <Text color="#fb923c" bold>{"\u2605"} </Text>
        <Text bold>Bookmarks</Text>
        <Text color={TEXT_DIM}>{"  "}{bookmarks.length}</Text>
      </Box>

      {/* Separator */}
      <Box paddingX={2} height={1}>
        <Text color={TEXT_DIM}>{repeat(SEPARATOR_THIN, Math.max(0, width - 4))}</Text>
      </Box>

      {bookmarks.length === 0 ? (
        <Box paddingX={2} flexDirection="column">
          <Text color={TEXT_MUTED} italic>No bookmarked notes</Text>
          <Text color={TEXT_MUTED}>Press B on a note to bookmark it</Text>
        </Box>
      ) : (
        <Box flexDirection="column" paddingX={2} flexGrow={1}>
          {visible.map((note, i) => {
            const actualIndex = i + scrollOffset;
            const isSelected = actualIndex === selectedIndex;
            return (
              <Box key={note.path}>
                <Text color={isSelected ? ACCENT : undefined} bold={isSelected}>
                  {isSelected ? "\u25B8 " : "  "}
                  {note.name}
                </Text>
                {note.relativePath !== note.name + ".md" && (
                  <Text color={TEXT_MUTED}>
                    {"  "}{note.relativePath}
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
          Enter:open  B:remove  J/K:reorder  Esc:close
        </Text>
      </Box>
    </Box>
  );
}
