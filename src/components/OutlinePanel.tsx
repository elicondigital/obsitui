import React from "react";
import { Box, Text } from "ink";
import type { HeadingEntry } from "../lib/outline.js";
import { ACCENT, ACCENT_TERTIARY, TEXT_MUTED, TEXT_DIM, TEXT_SECONDARY, SEPARATOR_THIN, repeat } from "../theme.js";

interface OutlinePanelProps {
  headings: HeadingEntry[];
  width: number;
  height: number;
  selectedIndex: number;
}

const LEVEL_COLORS = [
  ACCENT,           // h1 — violet
  "#e879f9",        // h2 — fuchsia
  ACCENT_TERTIARY,  // h3 — teal
  "#fbbf24",        // h4 — amber
  TEXT_SECONDARY,   // h5
  TEXT_MUTED,       // h6
] as const;

const LEVEL_ICONS = [
  "\u25C6", // h1 — filled diamond
  "\u25C7", // h2 — open diamond
  "\u25B8", // h3 — right pointer
  "\u25B9", // h4 — right pointer outline
  "\u00B7", // h5 — middle dot
  "\u00B7", // h6 — middle dot
] as const;

export function OutlinePanel({ headings, width, height, selectedIndex }: OutlinePanelProps) {
  const headerHeight = 2; // title + separator
  const footerHeight = 1;
  const viewableHeight = height - headerHeight - footerHeight;
  const innerWidth = Math.max(1, width - 4); // 2 padding each side

  // Scroll to keep selected in view
  let scrollOffset = 0;
  if (headings.length > viewableHeight) {
    scrollOffset = Math.max(0, Math.min(
      selectedIndex - Math.floor(viewableHeight / 2),
      headings.length - viewableHeight,
    ));
  }

  const visible = headings.slice(scrollOffset, scrollOffset + viewableHeight);

  if (headings.length === 0) {
    return (
      <Box flexDirection="column" width={width} height={height}>
        <Box paddingX={1} height={1}>
          <Text color={ACCENT} bold>{"\u2630"} Outline</Text>
        </Box>
        <Box paddingX={1} height={1}>
          <Text color={TEXT_DIM}>{repeat(SEPARATOR_THIN, Math.max(0, width - 2))}</Text>
        </Box>
        <Box paddingX={1} flexGrow={1} alignItems="center" justifyContent="center">
          <Text color={TEXT_DIM}>No headings</Text>
        </Box>
      </Box>
    );
  }

  return (
    <Box flexDirection="column" width={width} height={height}>
      {/* Header */}
      <Box paddingX={1} height={1} justifyContent="space-between">
        <Text color={ACCENT} bold>{"\u2630"} Outline</Text>
        <Text color={TEXT_DIM}>{headings.length}</Text>
      </Box>

      {/* Separator */}
      <Box paddingX={1} height={1}>
        <Text color={TEXT_DIM}>{repeat(SEPARATOR_THIN, Math.max(0, width - 2))}</Text>
      </Box>

      {/* Headings list */}
      <Box flexDirection="column" paddingX={1} flexGrow={1}>
        {visible.map((h, viewIdx) => {
          const absIdx = scrollOffset + viewIdx;
          const isSelected = absIdx === selectedIndex;
          const indent = Math.max(0, h.level - 1) * 2;
          const icon = LEVEL_ICONS[Math.min(h.level - 1, 5)] ?? "\u00B7";
          const color = LEVEL_COLORS[Math.min(h.level - 1, 5)] ?? TEXT_MUTED;
          const maxText = Math.max(1, innerWidth - indent - 2); // -2 for icon+space
          const label = h.text.length > maxText ? h.text.slice(0, maxText - 1) + "\u2026" : h.text;

          return (
            <Box key={absIdx} height={1}>
              <Text>
                {isSelected ? (
                  <Text color={color} bold backgroundColor="#374151">
                    {" ".repeat(indent)}{icon} {label}{"".padEnd(Math.max(0, innerWidth - indent - 2 - label.length))}
                  </Text>
                ) : (
                  <Text color={color}>
                    {" ".repeat(indent)}{icon} <Text color={h.level <= 2 ? color : TEXT_MUTED}>{label}</Text>
                  </Text>
                )}
              </Text>
            </Box>
          );
        })}
      </Box>

      {/* Footer */}
      <Box paddingX={1} height={1}>
        <Text color={TEXT_DIM}>
          j/k:nav  Enter:jump  O:close
        </Text>
      </Box>
    </Box>
  );
}
