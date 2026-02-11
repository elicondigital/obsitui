import React from "react";
import { Box, Text } from "ink";

interface SearchBarProps {
  query: string;
  isActive: boolean;
  resultCount?: number;
}

export function SearchBar({ query, isActive, resultCount }: SearchBarProps) {
  return (
    <Box>
      <Text color={isActive ? "yellow" : "gray"} bold={isActive}>
        {isActive ? "/" : " "}
      </Text>
      <Text color={isActive ? "white" : "gray"}>
        {query || (isActive ? "" : "Press / to search")}
      </Text>
      {isActive && <Text color="yellow">_</Text>}
      {query && resultCount !== undefined && (
        <Text dimColor> ({resultCount} results)</Text>
      )}
    </Box>
  );
}
