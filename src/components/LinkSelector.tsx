import React from "react";
import { Box, Text } from "ink";

interface LinkSelectorProps {
  links: string[];
  selectedIndex: number;
  width: number;
}

/**
 * Overlay that shows when user presses Tab in view mode
 * to select and follow a [[wiki-link]] in the current note.
 */
export function LinkSelector({ links, selectedIndex, width }: LinkSelectorProps) {
  if (links.length === 0) {
    return (
      <Box borderStyle="round" borderColor="blue" paddingX={1}>
        <Text dimColor>No links in this note</Text>
      </Box>
    );
  }

  const maxVisible = Math.min(links.length, 10);
  let scrollOffset = 0;
  if (selectedIndex >= maxVisible) {
    scrollOffset = selectedIndex - maxVisible + 1;
  }

  const visibleLinks = links.slice(scrollOffset, scrollOffset + maxVisible);

  return (
    <Box
      flexDirection="column"
      borderStyle="round"
      borderColor="blue"
      paddingX={1}
      width={Math.min(width - 4, 50)}
    >
      <Text bold color="blue">
        Follow Link
      </Text>
      {visibleLinks.map((link, i) => {
        const actualIndex = i + scrollOffset;
        const isSelected = actualIndex === selectedIndex;

        return (
          <Text
            key={`${link}-${actualIndex}`}
            bold={isSelected}
            inverse={isSelected}
            color={isSelected ? "cyan" : "blue"}
          >
            {isSelected ? "> " : "  "}
            [[{link}]]
          </Text>
        );
      })}
      <Text dimColor>
        j/k:select  Enter:follow  Esc:cancel
      </Text>
    </Box>
  );
}
