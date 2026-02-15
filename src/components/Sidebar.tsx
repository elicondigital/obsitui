import React from "react";
import { Box, Text } from "ink";
import {
  type VaultFolder,
  type VaultNote,
  type VaultEntry,
  isFolder,
} from "../lib/vault.js";
import {
  ACCENT,
  ACCENT_SECONDARY,
  TEXT_MUTED,
  TEXT_DIM,
  SIDEBAR_FOLDER_COLOR,
  SIDEBAR_FILE_COLOR,
  SIDEBAR_ACTIVE_COLOR,
  ICON_FOLDER_OPEN,
  ICON_FOLDER_CLOSED,
  ICON_FILE_MD,
  ICON_SELECTED,
  ICON_BOOKMARK,
  SEPARATOR_THIN,
  VERTICAL_BAR_THIN,
  BORDER_DIM,
  repeat,
} from "../theme.js";

interface SidebarProps {
  vault: VaultFolder;
  visibleEntries: Array<{ entry: VaultEntry; depth: number }>;
  selectedIndex: number;
  width: number;
  height: number;
  activeNotePath?: string;
  bookmarkedPaths?: Set<string>;
  pinnedNotes?: VaultNote[];
}

export function Sidebar({
  vault,
  visibleEntries,
  selectedIndex,
  width,
  height,
  activeNotePath,
  bookmarkedPaths,
  pinnedNotes,
}: SidebarProps) {
  const pinnedCount = pinnedNotes?.length ?? 0;
  const pinnedSectionHeight = pinnedCount > 0 ? pinnedCount + 2 : 0; // items + label + separator
  const maxVisible = height - 3 - pinnedSectionHeight; // header + separator + footer + pinned section
  let scrollOffset = 0;

  if (visibleEntries.length > maxVisible) {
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

  // Scroll indicator
  const showScrollbar = visibleEntries.length > maxVisible;
  const thumbSize = Math.max(1, Math.round((maxVisible / visibleEntries.length) * maxVisible));
  const scrollRatio = visibleEntries.length > maxVisible
    ? scrollOffset / (visibleEntries.length - maxVisible)
    : 0;
  const thumbPos = Math.floor(scrollRatio * (maxVisible - thumbSize));

  return (
    <Box flexDirection="column" width={width} height={height}>
      {/* Header */}
      <Box paddingX={1} height={1}>
        <Text color={ACCENT} bold>{"\u25C6"} </Text>
        <Text bold>{vault.name}</Text>
      </Box>

      {/* Separator */}
      <Box paddingX={1} height={1}>
        <Text color={TEXT_DIM}>
          {repeat(SEPARATOR_THIN, width - 2)}
        </Text>
      </Box>

      {/* Pinned notes */}
      {pinnedNotes && pinnedNotes.length > 0 && (
        <Box flexDirection="column" paddingX={1}>
          <Text color={ACCENT_SECONDARY} bold>{"\u{1F4CC}"} Pinned</Text>
          {pinnedNotes.map((note) => {
            const isActive = note.path === activeNotePath;
            const maxW = width - 4;
            const label = `  ${ICON_FILE_MD}${note.name}`;
            const truncated = label.length > maxW ? label.slice(0, maxW - 1) + "\u2026" : label;
            return (
              <Text
                key={note.path}
                color={isActive ? SIDEBAR_ACTIVE_COLOR : ACCENT_SECONDARY}
                bold={isActive}
              >
                {truncated}
              </Text>
            );
          })}
          <Text color={TEXT_DIM}>{repeat(SEPARATOR_THIN, width - 2)}</Text>
        </Box>
      )}

      {/* File tree */}
      <Box flexDirection="row" flexGrow={1}>
        <Box flexDirection="column" paddingLeft={1} width={showScrollbar ? width - 1 : width}>
          {visibleSlice.map(({ entry, depth }, i) => {
            const actualIndex = i + scrollOffset;
            const isSelected = actualIndex === selectedIndex;
            const isActive = !isFolder(entry) && entry.path === activeNotePath;
            const isBookmarked = !isFolder(entry) && bookmarkedPaths?.has(entry.relativePath);
            return (
              <SidebarItem
                key={`${actualIndex}-${entry.path}`}
                entry={entry}
                depth={depth}
                isSelected={isSelected}
                isActive={isActive}
                isBookmarked={!!isBookmarked}
                maxWidth={(showScrollbar ? width - 2 : width - 1)}
              />
            );
          })}
        </Box>

        {/* Scroll track */}
        {showScrollbar && (
          <Box flexDirection="column" width={1}>
            {Array.from({ length: maxVisible }, (_, i) => {
              const inThumb = i >= thumbPos && i < thumbPos + thumbSize;
              return (
                <Text key={i} color={inThumb ? ACCENT : TEXT_DIM}>
                  {inThumb ? "\u2588" : VERTICAL_BAR_THIN}
                </Text>
              );
            })}
          </Box>
        )}
      </Box>

      {/* Footer */}
      <Box paddingX={1} height={1} justifyContent="flex-end">
        <Text color={TEXT_DIM}>
          {visibleEntries.length} items
        </Text>
      </Box>
    </Box>
  );
}

interface SidebarItemProps {
  entry: VaultEntry;
  depth: number;
  isSelected: boolean;
  isActive: boolean;
  isBookmarked: boolean;
  maxWidth: number;
}

function SidebarItem({ entry, depth, isSelected, isActive, isBookmarked, maxWidth }: SidebarItemProps) {
  const folder = isFolder(entry);

  // Build tree-line prefix: dim vertical lines for depth
  let prefix = "";
  for (let d = 0; d < depth; d++) {
    prefix += VERTICAL_BAR_THIN + " ";
  }

  const icon = folder
    ? entry.expanded
      ? ICON_FOLDER_OPEN
      : ICON_FOLDER_CLOSED
    : ICON_FILE_MD;

  const bookmarkSuffix = isBookmarked ? ` ${ICON_BOOKMARK}` : "";
  const selector = isSelected ? ICON_SELECTED + " " : "  ";
  const label = `${selector}${prefix}${icon}${entry.name}`;
  const availableWidth = maxWidth - bookmarkSuffix.length;
  const truncatedLabel =
    label.length > availableWidth ? label.slice(0, availableWidth - 1) + "\u2026" : label;

  if (isSelected) {
    return (
      <Text color={ACCENT} bold>
        {truncatedLabel}
        {isBookmarked && <Text color={ACCENT_SECONDARY}>{bookmarkSuffix}</Text>}
      </Text>
    );
  }

  if (isActive) {
    return (
      <Text color={SIDEBAR_ACTIVE_COLOR}>
        {truncatedLabel}
        {isBookmarked && <Text color={ACCENT_SECONDARY}>{bookmarkSuffix}</Text>}
      </Text>
    );
  }

  return (
    <Text color={folder ? SIDEBAR_FOLDER_COLOR : SIDEBAR_FILE_COLOR}>
      {truncatedLabel}
      {isBookmarked && <Text color={ACCENT_SECONDARY}>{bookmarkSuffix}</Text>}
    </Text>
  );
}
