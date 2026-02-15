import * as path from "node:path";
import type { VaultFolder, VaultNote } from "./vault.js";
import { flattenNotes, loadNote } from "./vault.js";

export interface GraphNode {
  name: string;
  relativePath: string;
  note: VaultNote;
  x: number;
  y: number;
  connections: number;
}

export interface GraphEdge {
  from: string; // note name
  to: string;   // note name
}

export interface Graph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

/**
 * Build a link graph from the vault.
 */
export function buildGraph(vault: VaultFolder): Graph {
  const allNotes = flattenNotes(vault);
  const noteMap = new Map<string, VaultNote>();

  // Index notes by name (lowercase)
  for (const note of allNotes) {
    noteMap.set(note.name.toLowerCase(), note);
  }

  const edges: GraphEdge[] = [];
  const connectionCount = new Map<string, number>();

  // Build edges from links
  for (const note of allNotes) {
    const loaded = loadNote(note);
    if (!loaded.links) continue;

    for (const linkTarget of loaded.links) {
      const targetName = path.basename(linkTarget).toLowerCase();
      if (noteMap.has(targetName)) {
        edges.push({
          from: note.name,
          to: noteMap.get(targetName)!.name,
        });
        connectionCount.set(note.name, (connectionCount.get(note.name) ?? 0) + 1);
        connectionCount.set(
          noteMap.get(targetName)!.name,
          (connectionCount.get(noteMap.get(targetName)!.name) ?? 0) + 1,
        );
      }
    }
  }

  // Position nodes using force-directed-ish placement
  // Sort by connection count (most connected in center)
  const sortedNotes = [...allNotes].sort((a, b) => {
    const ca = connectionCount.get(a.name) ?? 0;
    const cb = connectionCount.get(b.name) ?? 0;
    return cb - ca;
  });

  const nodes: GraphNode[] = sortedNotes.map((note, i) => ({
    name: note.name,
    relativePath: note.relativePath,
    note,
    x: 0,
    y: 0,
    connections: connectionCount.get(note.name) ?? 0,
  }));

  return { nodes, edges };
}

/**
 * Build a local graph centered on a specific note (1-hop neighborhood).
 * Includes: the note itself, notes it links to, and notes that link to it.
 */
export function buildLocalGraph(vault: VaultFolder, centerNoteName: string): Graph {
  const allNotes = flattenNotes(vault);
  const noteMap = new Map<string, VaultNote>();
  for (const note of allNotes) {
    noteMap.set(note.name.toLowerCase(), note);
  }

  // Find the center note
  const centerNote = noteMap.get(centerNoteName.toLowerCase());
  if (!centerNote) return { nodes: [], edges: [] };

  const loadedCenter = loadNote(centerNote);
  const includedNames = new Set<string>([centerNote.name]);
  const edges: GraphEdge[] = [];

  // Add outgoing links (notes this note links to)
  if (loadedCenter.links) {
    for (const linkTarget of loadedCenter.links) {
      const targetName = path.basename(linkTarget).toLowerCase();
      const target = noteMap.get(targetName);
      if (target) {
        includedNames.add(target.name);
        edges.push({ from: centerNote.name, to: target.name });
      }
    }
  }

  // Add incoming links (notes that link to this note)
  for (const note of allNotes) {
    if (note.name === centerNote.name) continue;
    const loaded = loadNote(note);
    if (!loaded.links) continue;
    for (const linkTarget of loaded.links) {
      const targetName = path.basename(linkTarget).toLowerCase();
      if (targetName === centerNote.name.toLowerCase()) {
        includedNames.add(note.name);
        edges.push({ from: note.name, to: centerNote.name });
      }
    }
  }

  // Also add edges between the neighbor nodes themselves
  for (const noteName of includedNames) {
    if (noteName === centerNote.name) continue;
    const note = noteMap.get(noteName.toLowerCase());
    if (!note) continue;
    const loaded = loadNote(note);
    if (!loaded.links) continue;
    for (const linkTarget of loaded.links) {
      const targetName = path.basename(linkTarget).toLowerCase();
      const target = noteMap.get(targetName);
      if (target && includedNames.has(target.name) && target.name !== noteName) {
        // Avoid duplicate edges
        const alreadyExists = edges.some(
          (e) => e.from === noteName && e.to === target.name
        );
        if (!alreadyExists) {
          edges.push({ from: noteName, to: target.name });
        }
      }
    }
  }

  // Build connection counts
  const connectionCount = new Map<string, number>();
  for (const edge of edges) {
    connectionCount.set(edge.from, (connectionCount.get(edge.from) ?? 0) + 1);
    connectionCount.set(edge.to, (connectionCount.get(edge.to) ?? 0) + 1);
  }

  // Build nodes — center note first, then others sorted by connections
  const otherNames = [...includedNames].filter((n) => n !== centerNote.name);
  otherNames.sort((a, b) => (connectionCount.get(b) ?? 0) - (connectionCount.get(a) ?? 0));

  const nodeNames = [centerNote.name, ...otherNames];
  const nodes: GraphNode[] = nodeNames.map((name) => {
    const note = noteMap.get(name.toLowerCase())!;
    return {
      name: note.name,
      relativePath: note.relativePath,
      note,
      x: 0,
      y: 0,
      connections: connectionCount.get(note.name) ?? 0,
    };
  });

  return { nodes, edges };
}

/**
 * Render the graph as ASCII art for the terminal.
 * Uses a simple force-directed layout.
 */
export function renderGraphASCII(
  graph: Graph,
  width: number,
  height: number,
  focusNote?: string,
): string[] {
  const { nodes, edges } = graph;
  if (nodes.length === 0) return ["(empty graph)"];

  // Layout: place nodes in a grid-ish pattern
  // Focus node at center if specified
  const centerX = Math.floor(width / 2);
  const centerY = Math.floor(height / 2);

  // Simple circular layout
  const focusIndex = focusNote
    ? nodes.findIndex((n) => n.name === focusNote)
    : 0;

  const placed = layoutNodes(nodes, focusIndex >= 0 ? focusIndex : 0, width, height);

  // Create the canvas
  const canvas: string[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => " "),
  );

  // Draw edges first (as dots/lines between nodes)
  for (const edge of edges) {
    const fromNode = placed.find((n) => n.name === edge.from);
    const toNode = placed.find((n) => n.name === edge.to);
    if (!fromNode || !toNode) continue;

    drawLine(canvas, fromNode.x, fromNode.y, toNode.x, toNode.y, width, height);
  }

  // Draw nodes on top
  for (const node of placed) {
    const label = truncateLabel(node.name, 12);
    const isFocused = node.name === focusNote;
    const startX = Math.max(0, node.x - Math.floor(label.length / 2));

    for (let i = 0; i < label.length && startX + i < width; i++) {
      if (startX + i >= 0 && node.y >= 0 && node.y < height) {
        canvas[node.y]![startX + i] = label[i]!;
      }
    }

    // Draw connection indicator
    if (node.y > 0 && node.connections > 0) {
      const indicator = isFocused ? `[${node.connections}]` : `(${node.connections})`;
      const indX = Math.max(0, node.x - Math.floor(indicator.length / 2));
      const indY = Math.min(height - 1, node.y + 1);
      for (let i = 0; i < indicator.length && indX + i < width; i++) {
        if (indX + i >= 0) {
          canvas[indY]![indX + i] = indicator[i]!;
        }
      }
    }
  }

  return canvas.map((row) => row.join(""));
}

function layoutNodes(
  nodes: GraphNode[],
  focusIndex: number,
  width: number,
  height: number,
): GraphNode[] {
  if (nodes.length === 0) return [];

  const cx = Math.floor(width / 2);
  const cy = Math.floor(height / 2);
  const result = nodes.map((n) => ({ ...n }));

  // Place focus node at center
  result[focusIndex]!.x = cx;
  result[focusIndex]!.y = cy;

  // Place remaining nodes in concentric rings
  const remaining = result.filter((_, i) => i !== focusIndex);
  const radiusX = Math.floor(width * 0.35);
  const radiusY = Math.floor(height * 0.35);

  const ringCapacity = 8;
  let ring = 0;
  let posInRing = 0;

  for (const node of remaining) {
    const currentRing = ring + 1;
    const nodesInThisRing = Math.min(ringCapacity * currentRing, remaining.length - ring * ringCapacity);
    const angle = (posInRing / Math.max(nodesInThisRing, 1)) * 2 * Math.PI;

    const rx = Math.floor(radiusX * currentRing * 0.5);
    const ry = Math.floor(radiusY * currentRing * 0.5);

    node.x = Math.max(2, Math.min(width - 8, cx + Math.floor(Math.cos(angle) * rx)));
    node.y = Math.max(1, Math.min(height - 2, cy + Math.floor(Math.sin(angle) * ry)));

    posInRing++;
    if (posInRing >= ringCapacity * currentRing) {
      ring++;
      posInRing = 0;
    }
  }

  return result;
}

function drawLine(
  canvas: string[][],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
  height: number,
) {
  // Bresenham-ish with dot character
  const dx = Math.abs(x2 - x1);
  const dy = Math.abs(y2 - y1);
  const sx = x1 < x2 ? 1 : -1;
  const sy = y1 < y2 ? 1 : -1;
  let err = dx - dy;

  let cx = x1;
  let cy = y1;
  const steps = Math.max(dx, dy);

  for (let i = 0; i <= steps; i++) {
    if (cx >= 0 && cx < width && cy >= 0 && cy < height) {
      if (canvas[cy]![cx] === " ") {
        canvas[cy]![cx] = "·";
      }
    }

    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      cx += sx;
    }
    if (e2 < dx) {
      err += dx;
      cy += sy;
    }
  }
}

function truncateLabel(name: string, maxLen: number): string {
  if (name.length <= maxLen) return name;
  return name.slice(0, maxLen - 1) + "…";
}
