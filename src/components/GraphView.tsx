import React, { useMemo } from "react";
import { Box, Text } from "ink";
import type { VaultFolder } from "../lib/vault.js";
import { buildGraph, buildLocalGraph, renderGraphASCII, type GraphNode, type Graph } from "../lib/graph.js";
import { ACCENT, ACCENT_SECONDARY, ACCENT_TERTIARY, TEXT_MUTED, TEXT_DIM, SEPARATOR_THIN, repeat } from "../theme.js";

interface GraphViewProps {
  vault: VaultFolder;
  focusNote?: string;
  selectedNodeIndex: number;
  width: number;
  height: number;
  /** When set, show local graph for this note instead of global */
  localNoteName?: string;
}

export function GraphView({
  vault,
  focusNote,
  selectedNodeIndex,
  width,
  height,
  localNoteName,
}: GraphViewProps) {
  const graph = useMemo(
    () => localNoteName ? buildLocalGraph(vault, localNoteName) : buildGraph(vault),
    [vault, localNoteName],
  );
  const innerWidth = width - 4;
  const innerHeight = height - 5;

  const selectedNode = graph.nodes[selectedNodeIndex];
  const effectiveFocus = focusNote ?? selectedNode?.name;

  const asciiLines = useMemo(
    () => renderGraphASCII(graph, innerWidth, innerHeight, effectiveFocus),
    [graph, innerWidth, innerHeight, effectiveFocus],
  );

  return (
    <Box flexDirection="column" width={width} height={height}>
      {/* Header */}
      <Box paddingX={2} height={1} justifyContent="space-between">
        <Box>
          <Text color={ACCENT} bold>{"\u2B2A"} </Text>
          <Text bold>{localNoteName ? `Local Graph: ${localNoteName}` : "Graph"}</Text>
        </Box>
        <Text color={TEXT_DIM}>
          {graph.nodes.length} notes, {graph.edges.length} links
          {selectedNode && (
            <Text color={ACCENT_SECONDARY}>{" \u25B8 "}{selectedNode.name} ({selectedNode.connections})</Text>
          )}
        </Text>
      </Box>

      {/* Separator */}
      <Box paddingX={2} height={1}>
        <Text color={TEXT_DIM}>{repeat(SEPARATOR_THIN, Math.max(0, width - 4))}</Text>
      </Box>

      {/* Graph content */}
      <Box flexDirection="column" paddingX={2} flexGrow={1}>
        {graph.nodes.length === 0 ? (
          <Box flexDirection="column" justifyContent="center" alignItems="center" flexGrow={1}>
            <Text color={TEXT_MUTED}>{"\u2B2A"}</Text>
            <Text color={TEXT_MUTED} italic>No linked notes found</Text>
            <Text> </Text>
            <Text color={TEXT_DIM}>
              {localNoteName
                ? "This note has no outgoing or incoming links."
                : "Add [[wiki-links]] between notes to build a graph."}
            </Text>
          </Box>
        ) : (
          asciiLines.slice(0, innerHeight).map((line, i) => (
            <Text key={i}>
              {renderGraphLine(line, effectiveFocus, selectedNode?.name)}
            </Text>
          ))
        )}
      </Box>

      {/* Footer */}
      <Box paddingX={2} height={1} justifyContent="space-between">
        <Text color={TEXT_DIM}>
          {graph.nodes.length > 0 ? "j/k:select  Enter:open  f:focus  l:toggle  " : ""}Esc:close
        </Text>
        {graph.nodes.length > 0 && (
          <Text color={TEXT_DIM}>
            {selectedNodeIndex + 1}/{graph.nodes.length}
          </Text>
        )}
      </Box>
    </Box>
  );
}

function renderGraphLine(
  line: string,
  focusNote?: string,
  selectedName?: string,
): React.ReactNode {
  const highlights = [focusNote, selectedName].filter(Boolean) as string[];

  if (highlights.length === 0) {
    return <Text>{colorLine(line)}</Text>;
  }

  let remaining = line;
  const parts: React.ReactNode[] = [];
  let keyIdx = 0;

  for (const name of highlights) {
    const idx = remaining.indexOf(name);
    if (idx >= 0) {
      if (idx > 0) {
        parts.push(<React.Fragment key={keyIdx++}>{colorLine(remaining.slice(0, idx))}</React.Fragment>);
      }
      const isSelected = name === selectedName;
      parts.push(
        <Text key={keyIdx++} color={isSelected ? ACCENT : ACCENT_SECONDARY} bold>
          {name}
        </Text>,
      );
      remaining = remaining.slice(idx + name.length);
    }
  }

  if (remaining) {
    parts.push(<React.Fragment key={keyIdx++}>{colorLine(remaining)}</React.Fragment>);
  }

  return <>{parts}</>;
}

function colorLine(text: string): React.ReactNode {
  const parts: React.ReactNode[] = [];
  let current = "";
  let isDot = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    const charIsDot = ch === "\u00B7";

    if (charIsDot !== isDot && current) {
      parts.push(
        isDot ? (
          <Text key={`d${i}`} color={TEXT_MUTED}>{current}</Text>
        ) : (
          <Text key={`t${i}`} color={ACCENT_TERTIARY}>{current}</Text>
        ),
      );
      current = "";
    }
    current += ch;
    isDot = charIsDot;
  }

  if (current) {
    parts.push(
      isDot ? (
        <Text key="dlast" color={TEXT_MUTED}>{current}</Text>
      ) : (
        <Text key="tlast" color={ACCENT_TERTIARY}>{current}</Text>
      ),
    );
  }

  return <>{parts}</>;
}
