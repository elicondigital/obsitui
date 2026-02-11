import React, { useMemo } from "react";
import { Box, Text } from "ink";
import type { VaultFolder } from "../lib/vault.js";
import { buildGraph, renderGraphASCII, type GraphNode } from "../lib/graph.js";

interface GraphViewProps {
  vault: VaultFolder;
  focusNote?: string;
  selectedNodeIndex: number;
  width: number;
  height: number;
}

export function GraphView({
  vault,
  focusNote,
  selectedNodeIndex,
  width,
  height,
}: GraphViewProps) {
  const graph = useMemo(() => buildGraph(vault), [vault]);
  const innerWidth = width - 4;
  const innerHeight = height - 5;

  const selectedNode = graph.nodes[selectedNodeIndex];
  const effectiveFocus = focusNote ?? selectedNode?.name;

  const asciiLines = useMemo(
    () => renderGraphASCII(graph, innerWidth, innerHeight, effectiveFocus),
    [graph, innerWidth, innerHeight, effectiveFocus],
  );

  return (
    <Box
      flexDirection="column"
      width={width}
      height={height}
      borderStyle="single"
      borderColor="green"
    >
      <Box paddingX={1} justifyContent="space-between">
        <Text bold color="green">
          Graph View
        </Text>
        <Text dimColor>
          {graph.nodes.length} notes, {graph.edges.length} links
          {selectedNode && (
            <Text color="cyan"> | {selectedNode.name} ({selectedNode.connections})</Text>
          )}
        </Text>
      </Box>

      <Box flexDirection="column" paddingX={1} flexGrow={1}>
        {asciiLines.slice(0, innerHeight).map((line, i) => (
          <Text key={i}>
            {renderGraphLine(line, effectiveFocus, selectedNode?.name)}
          </Text>
        ))}
      </Box>

      <Box paddingX={1}>
        <Text dimColor>
          j/k:select node  Enter:open  f:focus  Esc:close
        </Text>
        <Text dimColor>
          {" "}[{selectedNodeIndex + 1}/{graph.nodes.length}]
        </Text>
      </Box>
    </Box>
  );
}

/** Export graph nodes count for App to clamp index */
export function getGraphNodeCount(vault: VaultFolder): number {
  return buildGraph(vault).nodes.length;
}

function renderGraphLine(
  line: string,
  focusNote?: string,
  selectedName?: string,
): React.ReactNode {
  // Highlight focus and selected nodes
  const highlights = [focusNote, selectedName].filter(Boolean) as string[];

  if (highlights.length === 0) {
    return <Text>{colorLine(line)}</Text>;
  }

  // Find and highlight node names in the line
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
        <Text key={keyIdx++} color={isSelected ? "cyan" : "green"} bold inverse={isSelected}>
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
          <Text key={`d${i}`} dimColor color="blue">{current}</Text>
        ) : (
          <Text key={`t${i}`} color="green">{current}</Text>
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
        <Text key="dlast" dimColor color="blue">{current}</Text>
      ) : (
        <Text key="tlast" color="green">{current}</Text>
      ),
    );
  }

  return <>{parts}</>;
}
