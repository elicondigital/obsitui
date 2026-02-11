import React from "react";
import { Box, Text } from "ink";
import {
  type VaultFolder,
  type VaultEntry,
  isFolder,
} from "../lib/vault.js";

interface SidebarProps {
  vault: VaultFolder;
  /** Pre-computed visible entries from App (avoids double computation) */
  visibleEntries: Array<{ entry: VaultEntry; depth: number }>;
  selectedIndex: number;
  width: number;
  height: number;
}

const FOLDER_ICON_OPEN = "v ";
const FOLDER_ICON_CLOSED = "> ";
const FILE_ICON = "  ";

export function Sidebar({
  vault,
  visibleEntries,
  selectedIndex,
  width,
  height,
}: SidebarProps) {
  // Calculate scroll offset to keep selected item visible in BOTH directions
  const maxVisible = height - 2; // account for header/border
  let scrollOffset = 0;

  if (visibleEntries.length > maxVisible) {
    // Keep selected item centered-ish, with some padding
    const padding = Math.floor(maxVisible / 4);
    if (selectedIndex > maxVisible - padding) {
      scrollOffset = Math.min(
        selectedIndex - maxVisible + padding + 1,
        visibleEntries.length - maxVisible,
      );
    }
    if (selectedIndex < scrollOffset + padding) {
      scrollOffset = Math.max(0, selectedIndex - padding);
    }
  }

  const visibleSlice = visibleEntries.slice(scrollOffset, scrollOffset + maxVisible);

  return (
    <Box
      flexDirection="column"
      width={width}
      height={height}
      borderStyle="single"
      borderColor="gray"
    >
      <Box paddingX={1}>
        <Text bold color="cyan">
          {vault.name}
        </Text>
      </Box>
      <Box flexDirection="column" paddingX={1} flexGrow={1}>
        {visibleSlice.map(({ entry, depth }, i) => {
          const actualIndex = i + scrollOffset;
          const isSelected = actualIndex === selectedIndex;
          return (
            <SidebarItem
              key={`${actualIndex}-${entry.path}`}
              entry={entry}
              depth={depth}
              isSelected={isSelected}
              maxWidth={width - 4}
            />
          );
        })}
      </Box>
      {visibleEntries.length > maxVisible && (
        <Box paddingX={1} justifyContent="flex-end">
          <Text dimColor>
            {scrollOffset + 1}-{Math.min(scrollOffset + maxVisible, visibleEntries.length)}/{visibleEntries.length}
          </Text>
        </Box>
      )}
    </Box>
  );
}

interface SidebarItemProps {
  entry: VaultEntry;
  depth: number;
  isSelected: boolean;
  maxWidth: number;
}

function SidebarItem({ entry, depth, isSelected, maxWidth }: SidebarItemProps) {
  const indent = "  ".repeat(depth);
  const folder = isFolder(entry);
  const icon = folder
    ? entry.expanded
      ? FOLDER_ICON_OPEN
      : FOLDER_ICON_CLOSED
    : FILE_ICON;

  const label = `${indent}${icon}${entry.name}`;
  const truncated =
    label.length > maxWidth ? label.slice(0, maxWidth - 1) + "\u2026" : label;

  return (
    <Text
      color={folder ? "yellow" : undefined}
      bold={isSelected}
      inverse={isSelected}
    >
      {truncated}
    </Text>
  );
}
