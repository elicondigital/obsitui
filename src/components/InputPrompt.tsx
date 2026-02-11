import React from "react";
import { Box, Text } from "ink";

interface InputPromptProps {
  label: string;
  value: string;
  placeholder?: string;
  width?: number;
}

/**
 * Simple text input prompt overlay for file operations
 * (create note, rename note, etc.)
 */
export function InputPrompt({ label, value, placeholder, width }: InputPromptProps) {
  return (
    <Box
      flexDirection="column"
      borderStyle="round"
      borderColor="cyan"
      paddingX={1}
      width={width ?? 50}
    >
      <Text bold color="cyan">
        {label}
      </Text>
      <Box>
        <Text color="white">
          {value || (placeholder ? <Text dimColor>{placeholder}</Text> : "")}
        </Text>
        <Text color="cyan">|</Text>
      </Box>
      <Text dimColor>
        Enter:confirm  Esc:cancel
      </Text>
    </Box>
  );
}
