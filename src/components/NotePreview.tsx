import React, { useMemo, useState, useEffect, useRef } from "react";
import { Box, Text } from "ink";
import type { VaultNote } from "../lib/vault.js";
import { loadNote } from "../lib/vault.js";
import { parseMarkdown, segmentsToText } from "../lib/markdown.js";

interface NotePreviewProps {
  note: VaultNote | null;
  width: number;
  height: number;
}

/**
 * Compact note preview shown below the sidebar when hovering over files.
 * Includes debounce to avoid loading on every j/k keystroke.
 */
export function NotePreview({ note, width, height }: NotePreviewProps) {
  const [debouncedNote, setDebouncedNote] = useState<VaultNote | null>(note);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setDebouncedNote(note);
    }, 100); // 100ms debounce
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
      <Box
        flexDirection="column"
        width={width}
        height={height}
        borderStyle="single"
        borderColor="gray"
      >
        <Box paddingX={1}>
          <Text dimColor>
            {note ? "Cannot preview" : "Hover over a note to preview"}
          </Text>
        </Box>
      </Box>
    );
  }

  const lines = parseMarkdown(loaded.content);
  const maxVisible = height - 3;
  const previewLines = lines.slice(0, maxVisible);
  const maxW = width - 4;

  return (
    <Box
      flexDirection="column"
      width={width}
      height={height}
      borderStyle="single"
      borderColor="gray"
    >
      <Box paddingX={1}>
        <Text bold dimColor>
          {loaded.name}
        </Text>
        {loaded.tags && loaded.tags.length > 0 && (
          <Text dimColor>
            {" "}{loaded.tags.map((t) => `#${t}`).join(" ")}
          </Text>
        )}
      </Box>
      <Box flexDirection="column" paddingX={1}>
        {previewLines.map((line, i) => {
          const text = segmentsToText(line.segments);
          const truncated = text.length > maxW ? text.slice(0, maxW - 1) + "\u2026" : text;

          switch (line.type) {
            case "h1":
            case "h2":
            case "h3":
              return <Text key={i} bold dimColor>{truncated}</Text>;
            case "code":
              return <Text key={i} color="green" dimColor>{truncated}</Text>;
            case "empty":
              return <Text key={i}> </Text>;
            default:
              return <Text key={i} dimColor>{truncated}</Text>;
          }
        })}
      </Box>
    </Box>
  );
}
