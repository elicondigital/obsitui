import React from "react";
import { Box, Text } from "ink";
import type { VaultNote } from "../lib/vault.js";
import { ACCENT, ACCENT_SECONDARY, TEXT_MUTED, TEXT_DIM, SEPARATOR_THIN, VERTICAL_BAR, repeat } from "../theme.js";

export interface TagEntry {
  tag: string;
  count: number;
}

interface TagBrowserProps {
  view: "tags" | "notes";
  tags: TagEntry[];
  selectedTag: string | null;
  tagSelectedIndex: number;
  notes: VaultNote[];
  noteSelectedIndex: number;
  width: number;
  height: number;
}

export function TagBrowser({
  view,
  tags,
  selectedTag,
  tagSelectedIndex,
  notes,
  noteSelectedIndex,
  width,
  height,
}: TagBrowserProps) {
  const halfWidth = Math.floor(width / 2);

  return (
    <Box flexDirection="row" width={width} height={height}>
      <TagList
        tags={tags}
        selectedIndex={tagSelectedIndex}
        activeTag={selectedTag}
        width={halfWidth}
        height={height}
        isActive={view === "tags"}
      />
      <TagNoteList
        notes={notes}
        selectedIndex={noteSelectedIndex}
        tag={selectedTag}
        width={width - halfWidth}
        height={height}
        isActive={view === "notes"}
      />
    </Box>
  );
}

interface TagListProps {
  tags: TagEntry[];
  selectedIndex: number;
  activeTag: string | null;
  width: number;
  height: number;
  isActive: boolean;
}

function TagList({
  tags,
  selectedIndex,
  activeTag,
  width,
  height,
  isActive,
}: TagListProps) {
  const maxVisible = height - 3;
  let scrollOffset = 0;
  if (selectedIndex >= maxVisible) {
    scrollOffset = selectedIndex - maxVisible + 1;
  }

  const visibleTags = tags.slice(scrollOffset, scrollOffset + maxVisible);

  return (
    <Box flexDirection="column" width={width} height={height}>
      {/* Header */}
      <Box paddingX={1} height={1}>
        <Text color="#fb923c" bold># </Text>
        <Text bold>Tags</Text>
        <Text color={TEXT_DIM}>{"  "}{tags.length}</Text>
      </Box>

      {/* Separator */}
      <Box paddingX={1} height={1}>
        <Text color={isActive ? ACCENT : TEXT_DIM}>{repeat(SEPARATOR_THIN, width - 2)}</Text>
      </Box>

      <Box flexDirection="column" paddingX={1} flexGrow={1}>
        {visibleTags.map((entry, i) => {
          const actualIndex = i + scrollOffset;
          const isSelected = actualIndex === selectedIndex;
          const isActiveTag = entry.tag === activeTag;
          const maxTagWidth = width - 10;
          const tagLabel =
            entry.tag.length > maxTagWidth
              ? entry.tag.slice(0, maxTagWidth - 1) + "\u2026"
              : entry.tag;

          return (
            <Text
              key={entry.tag}
              bold={isSelected}
              color={isSelected ? ACCENT : isActiveTag ? ACCENT_SECONDARY : undefined}
            >
              {isSelected ? "\u25B8 " : "  "}
              #{tagLabel}
              <Text color={TEXT_MUTED}> ({entry.count})</Text>
            </Text>
          );
        })}
      </Box>

      {tags.length > maxVisible && (
        <Box paddingX={1} height={1} justifyContent="flex-end">
          <Text color={TEXT_MUTED}>
            {scrollOffset + 1}-{Math.min(scrollOffset + maxVisible, tags.length)}/{tags.length}
          </Text>
        </Box>
      )}
    </Box>
  );
}

interface TagNoteListProps {
  notes: VaultNote[];
  selectedIndex: number;
  tag: string | null;
  width: number;
  height: number;
  isActive: boolean;
}

function TagNoteList({
  notes,
  selectedIndex,
  tag,
  width,
  height,
  isActive,
}: TagNoteListProps) {
  const maxVisible = height - 3;
  let scrollOffset = 0;
  if (selectedIndex >= maxVisible) {
    scrollOffset = selectedIndex - maxVisible + 1;
  }

  const visibleNotes = notes.slice(scrollOffset, scrollOffset + maxVisible);

  return (
    <Box flexDirection="column" width={width} height={height}>
      {/* Header */}
      <Box paddingX={1} height={1}>
        <Text bold>{tag ? `#${tag}` : "Notes"}</Text>
        {tag && <Text color={TEXT_DIM}>{"  "}{notes.length} notes</Text>}
      </Box>

      {/* Separator */}
      <Box paddingX={1} height={1}>
        <Text color={isActive ? ACCENT : TEXT_DIM}>{repeat(SEPARATOR_THIN, width - 2)}</Text>
      </Box>

      <Box flexDirection="column" paddingX={1} flexGrow={1}>
        {!tag ? (
          <Text color={TEXT_MUTED} italic>Select a tag</Text>
        ) : notes.length === 0 ? (
          <Text color={TEXT_MUTED} italic>No notes with this tag</Text>
        ) : (
          visibleNotes.map((note, i) => {
            const actualIndex = i + scrollOffset;
            const isSelected = actualIndex === selectedIndex;

            return (
              <Text
                key={note.path}
                bold={isSelected}
                color={isSelected ? ACCENT : undefined}
              >
                {isSelected ? "\u25B8 " : "  "}
                {note.name}
                <Text color={TEXT_MUTED}>{"  "}{note.relativePath}</Text>
              </Text>
            );
          })
        )}
      </Box>

      {notes.length > maxVisible && (
        <Box paddingX={1} height={1} justifyContent="flex-end">
          <Text color={TEXT_MUTED}>
            {scrollOffset + 1}-{Math.min(scrollOffset + maxVisible, notes.length)}/{notes.length}
          </Text>
        </Box>
      )}
    </Box>
  );
}
