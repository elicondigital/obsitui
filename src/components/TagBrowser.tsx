import React from "react";
import { Box, Text } from "ink";
import type { VaultNote } from "../lib/vault.js";

export interface TagEntry {
  tag: string;
  count: number;
}

interface TagBrowserProps {
  /** "tags" = browsing tag list, "notes" = viewing notes for a tag */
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
      {/* Tag list */}
      <TagList
        tags={tags}
        selectedIndex={tagSelectedIndex}
        activeTag={selectedTag}
        width={halfWidth}
        height={height}
        isActive={view === "tags"}
      />

      {/* Notes for selected tag */}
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
    <Box
      flexDirection="column"
      width={width}
      height={height}
      borderStyle="single"
      borderColor={isActive ? "yellow" : "gray"}
    >
      <Box paddingX={1}>
        <Text bold color="yellow">
          Tags
        </Text>
        <Text dimColor> ({tags.length})</Text>
      </Box>

      <Box flexDirection="column" paddingX={1} flexGrow={1}>
        {visibleTags.map((entry, i) => {
          const actualIndex = i + scrollOffset;
          const isSelected = actualIndex === selectedIndex;
          const isActive = entry.tag === activeTag;
          const maxTagWidth = width - 10;
          const tagLabel =
            entry.tag.length > maxTagWidth
              ? entry.tag.slice(0, maxTagWidth - 1) + "…"
              : entry.tag;

          return (
            <Text
              key={entry.tag}
              bold={isSelected}
              inverse={isSelected}
              color={isSelected ? "cyan" : isActive ? "yellow" : undefined}
            >
              #{tagLabel}
              <Text dimColor> ({entry.count})</Text>
            </Text>
          );
        })}
      </Box>

      {tags.length > maxVisible && (
        <Box paddingX={1} justifyContent="flex-end">
          <Text dimColor>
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
    <Box
      flexDirection="column"
      width={width}
      height={height}
      borderStyle="single"
      borderColor={isActive ? "cyan" : "gray"}
    >
      <Box paddingX={1}>
        <Text bold color="cyan">
          {tag ? `Notes tagged #${tag}` : "Select a tag"}
        </Text>
        {tag && <Text dimColor> ({notes.length})</Text>}
      </Box>

      <Box flexDirection="column" paddingX={1} flexGrow={1}>
        {!tag ? (
          <Text dimColor>Use j/k to select a tag, then Enter or l</Text>
        ) : notes.length === 0 ? (
          <Text dimColor>No notes with this tag</Text>
        ) : (
          visibleNotes.map((note, i) => {
            const actualIndex = i + scrollOffset;
            const isSelected = actualIndex === selectedIndex;

            return (
              <Text
                key={note.path}
                bold={isSelected}
                inverse={isSelected}
                color={isSelected ? "cyan" : undefined}
              >
                {isSelected ? "> " : "  "}
                {note.name}
                <Text dimColor> {note.relativePath}</Text>
              </Text>
            );
          })
        )}
      </Box>

      {notes.length > maxVisible && (
        <Box paddingX={1} justifyContent="flex-end">
          <Text dimColor>
            {scrollOffset + 1}-{Math.min(scrollOffset + maxVisible, notes.length)}/{notes.length}
          </Text>
        </Box>
      )}
    </Box>
  );
}
