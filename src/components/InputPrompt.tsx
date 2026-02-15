import React from "react";
import { Box, Text } from "ink";
import { ACCENT, ACCENT_SECONDARY, TEXT_MUTED, TEXT_DIM, SEPARATOR_THIN, ICON_CURSOR, repeat } from "../theme.js";

interface InputPromptProps {
  label: string;
  value: string;
  placeholder?: string;
  width?: number;
}

export function InputPrompt({ label, value, placeholder, width }: InputPromptProps) {
  return (
    <Box
      flexDirection="column"
      borderStyle="round"
      borderColor={ACCENT}
      paddingX={1}
      width={width ?? 50}
    >
      <Text color={ACCENT_SECONDARY} bold>{"\u270E"} {label}</Text>
      <Text color={TEXT_DIM}>{repeat(SEPARATOR_THIN, 20)}</Text>
      <Box>
        <Text>
          {value || (placeholder ? <Text color={TEXT_DIM}>{placeholder}</Text> : "")}
        </Text>
        <Text color={ACCENT}>{ICON_CURSOR}</Text>
      </Box>
      <Text color={TEXT_DIM}>
        Enter:confirm  Esc:cancel
      </Text>
    </Box>
  );
}
