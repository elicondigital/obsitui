import React from "react";
import { Box, Text } from "ink";
import { ACCENT, ACCENT_SECONDARY, TEXT_MUTED, TEXT_DIM, ICON_CURSOR } from "../theme.js";

interface SearchBarProps {
  query: string;
  isActive: boolean;
  resultCount?: number;
}

export function SearchBar({ query, isActive, resultCount }: SearchBarProps) {
  if (!isActive) return null;

  return (
    <Box height={1}>
      <Text backgroundColor={ACCENT_SECONDARY} color="#1f2937" bold>
        {" \u2315 "}
      </Text>
      <Text> </Text>
      <Text>{query}</Text>
      <Text color={ACCENT}>{ICON_CURSOR}</Text>
      {resultCount !== undefined && (
        <Text color={TEXT_DIM}>{"  "}{resultCount} results</Text>
      )}
    </Box>
  );
}
