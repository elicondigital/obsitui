import React, { useMemo, useState, useEffect, useRef } from "react";
import { Box, Text } from "ink";
import type { VaultNote } from "../lib/vault.js";
import { loadNote } from "../lib/vault.js";
import { parseMarkdown, segmentsToText } from "../lib/markdown.js";
import { TEXT_MUTED, TEXT_DIM, ACCENT_TERTIARY, HEADING_H1_COLOR, SEPARATOR_THIN, repeat } from "../theme.js";

interface NotePreviewProps {
  note: VaultNote | null;
  width: number;
  height: number;
}

export function NotePreview({ note, width, height }: NotePreviewProps) {
  const [debouncedNote, setDebouncedNote] = useState<VaultNote | null>(note);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setDebouncedNote(note);
    }, 100);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [note?.path]);

  const loaded = useMemo(() => {
    if (!debouncedNote) return null;
    try {
      return loadNote(debouncedNote);
    } catch {
      return null;
    }
  }, [debouncedNote?.path]);

  if (!loaded || !loaded.content) {
    return (
      <Box flexDirection="column" width={width} height={height}>
        <Box paddingX={1} height={1}>
          <Text color={TEXT_DIM}>
            {repeat(SEPARATOR_THIN, width - 2)}
          </Text>
        </Box>
        <Box paddingX={1} justifyContent="center" flexGrow={1}>
          <Text color={TEXT_DIM} italic>
            {note ? "\u25C7 Cannot preview" : "\u25C7 Select a note"}
          </Text>
        </Box>
      </Box>
    );
  }

  const lines = parseMarkdown(loaded.content);
  const maxVisible = height - 2;
  const previewLines = lines.slice(0, maxVisible);
  const maxW = width - 3;

  return (
    <Box flexDirection="column" width={width} height={height}>
      {/* Separator */}
      <Box paddingX={1} height={1}>
        <Text color={TEXT_DIM}>
          {repeat(SEPARATOR_THIN, width - 2)}
        </Text>
      </Box>

      {/* Preview title */}
      <Box paddingX={1} height={1}>
        <Text color={HEADING_H1_COLOR} bold>
          {"\u25C7"} {loaded.name}
        </Text>
        {loaded.tags && loaded.tags.length > 0 && (
          <Text color={ACCENT_TERTIARY}>
            {"  "}{loaded.tags.map((t) => `#${t}`).join(" ")}
          </Text>
        )}
      </Box>

      {/* Preview content — faded */}
      <Box flexDirection="column" paddingX={1}>
        {previewLines.map((line, i) => {
          const text = segmentsToText(line.segments);
          const truncated = text.length > maxW ? text.slice(0, maxW - 1) + "\u2026" : text;
          // Progressively dim lines further down
          const isLast = i >= maxVisible - 2;
          const color = isLast ? TEXT_DIM : TEXT_MUTED;

          switch (line.type) {
            case "h1":
            case "h2":
            case "h3":
              return <Text key={i} bold color={TEXT_MUTED}>{truncated}</Text>;
            case "code":
              return <Text key={i} color="#34d399">{truncated}</Text>;
            case "empty":
              return <Text key={i}> </Text>;
            default:
              return <Text key={i} color={color}>{truncated}</Text>;
          }
        })}
      </Box>
    </Box>
  );
}
