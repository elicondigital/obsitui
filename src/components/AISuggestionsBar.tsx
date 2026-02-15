import React from "react";
import { Box, Text } from "ink";
import type { LinkSuggestion } from "../lib/ai/suggest.js";
import { TEXT_MUTED, TEXT_DIM } from "../theme.js";

interface AISuggestionsBarProps {
  tags: string[];
  links: LinkSuggestion[];
  selectedIndex: number;
  width: number;
}

/**
 * Compact bar showing AI-suggested tags and links.
 * Shown at the bottom of NoteView when suggestions are available.
 */
export function AISuggestionsBar({
  tags,
  links,
  selectedIndex,
  width,
}: AISuggestionsBarProps) {
  if (tags.length === 0 && links.length === 0) return null;

  const items: Array<{ type: "tag" | "link"; label: string; detail?: string }> = [];
  for (const tag of tags) {
    items.push({ type: "tag", label: `#${tag}` });
  }
  for (const link of links) {
    items.push({ type: "link", label: `[[${link.target}]]`, detail: link.reason });
  }

  return (
    <Box flexDirection="column" paddingX={2} width={width}>
      <Box height={1}>
        <Text color="#818cf8" bold>{"\u2726"} AI Suggestions</Text>
        <Text color={TEXT_DIM}>{"  "}a:accept  Esc:dismiss</Text>
      </Box>
      {items.map((item, i) => {
        const isSelected = i === selectedIndex;
        return (
          <Box key={`${item.type}-${item.label}`}>
            <Text color={isSelected ? "#818cf8" : undefined} bold={isSelected}>
              {isSelected ? "\u25B8 " : "  "}
              {item.label}
            </Text>
            {item.detail && (
              <Text color={TEXT_DIM}>{"  "}{item.detail}</Text>
            )}
          </Box>
        );
      })}
    </Box>
  );
}
