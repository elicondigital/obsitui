import React from "react";
import { Box, Text } from "ink";
import { ACCENT, ACCENT_TERTIARY, TEXT_MUTED, TEXT_DIM, SEPARATOR_THIN, repeat } from "../theme.js";

interface LinkSelectorProps {
  links: string[];
  selectedIndex: number;
  width: number;
}

export function LinkSelector({ links, selectedIndex, width }: LinkSelectorProps) {
  if (links.length === 0) {
    return (
      <Box borderStyle="round" borderColor={ACCENT} paddingX={1}>
        <Text color={TEXT_MUTED} italic>No links in this note</Text>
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
      borderColor={ACCENT}
      paddingX={1}
      width={Math.min(width - 4, 50)}
    >
      <Text color={ACCENT_TERTIARY} bold>{"\u21C4"} Follow Link</Text>
      <Text color={TEXT_DIM}>{repeat(SEPARATOR_THIN, 20)}</Text>
      {visibleLinks.map((link, i) => {
        const actualIndex = i + scrollOffset;
        const isSelected = actualIndex === selectedIndex;

        return (
          <Text
            key={`${link}-${actualIndex}`}
            bold={isSelected}
            color={isSelected ? ACCENT : ACCENT_TERTIARY}
          >
            {isSelected ? "\u25B8 " : "  "}
            {link}
          </Text>
        );
      })}
      <Text color={TEXT_DIM}>
        Enter:follow  Esc:cancel
      </Text>
    </Box>
  );
}
