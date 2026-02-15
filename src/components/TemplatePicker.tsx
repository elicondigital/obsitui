import React from "react";
import { Box, Text } from "ink";
import type { Template } from "../lib/templates.js";
import { ACCENT, TEXT_MUTED, SEPARATOR_THIN } from "../theme.js";

interface TemplatePickerProps {
  templates: Template[];
  selectedIndex: number;
  noteName: string;
  width?: number;
}

export function TemplatePicker({
  templates,
  selectedIndex,
  noteName,
  width,
}: TemplatePickerProps) {
  const w = width ?? 50;
  const items = ["(Blank note)", ...templates.map((t) => t.name)];

  return (
    <Box
      flexDirection="column"
      borderStyle="round"
      borderColor={ACCENT}
      paddingX={1}
      width={w}
    >
      <Text bold>Template for "{noteName}"</Text>
      <Text color={TEXT_MUTED}>{SEPARATOR_THIN.repeat(Math.max(0, w - 4))}</Text>

      <Box flexDirection="column" marginTop={0}>
        {items.map((item, i) => {
          const isSelected = i === selectedIndex;
          return (
            <Box key={item}>
              <Text
                bold={isSelected}
                color={isSelected ? ACCENT : i === 0 ? TEXT_MUTED : undefined}
              >
                {isSelected ? "\u25B8 " : "  "}
                {item}
              </Text>
            </Box>
          );
        })}
      </Box>

      <Text color={TEXT_MUTED}>
        Enter select  Esc blank note
      </Text>
    </Box>
  );
}
