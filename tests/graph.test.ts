import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { buildGraph, buildLocalGraph, renderGraphASCII } from "../src/lib/graph.js";
import { scanVault } from "../src/lib/vault.js";

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "obsitui-graph-test-"));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function createNote(name: string, content: string, subfolder?: string): string {
  const dir = subfolder ? path.join(tmpDir, subfolder) : tmpDir;
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const filePath = path.join(dir, `${name}.md`);
  fs.writeFileSync(filePath, content);
  return filePath;
}

describe("buildGraph", () => {
  it("returns empty graph for empty vault", () => {
    const vault = scanVault(tmpDir);
    const graph = buildGraph(vault);

    expect(graph.nodes).toHaveLength(0);
    expect(graph.edges).toHaveLength(0);
  });

  it("creates nodes for all notes", () => {
    createNote("alpha", "# Alpha");
    createNote("beta", "# Beta");
    createNote("gamma", "# Gamma");

    const vault = scanVault(tmpDir);
    const graph = buildGraph(vault);

    expect(graph.nodes).toHaveLength(3);
    const names = graph.nodes.map((n) => n.name);
    expect(names).toContain("alpha");
    expect(names).toContain("beta");
    expect(names).toContain("gamma");
  });

  it("builds edges from wiki-links", () => {
    createNote("alpha", "# Alpha\nLinks to [[beta]] and [[gamma]]");
    createNote("beta", "# Beta\nLinks to [[alpha]]");
    createNote("gamma", "# Gamma\nNo links here");

    const vault = scanVault(tmpDir);
    const graph = buildGraph(vault);

    // alpha -> beta, alpha -> gamma, beta -> alpha
    expect(graph.edges).toHaveLength(3);
    expect(graph.edges).toContainEqual({ from: "alpha", to: "beta" });
    expect(graph.edges).toContainEqual({ from: "alpha", to: "gamma" });
    expect(graph.edges).toContainEqual({ from: "beta", to: "alpha" });
  });

  it("counts connections correctly", () => {
    createNote("alpha", "# Alpha\nLinks to [[beta]] and [[gamma]]");
    createNote("beta", "# Beta\nLinks to [[alpha]]");
    createNote("gamma", "# Gamma\nNo links here");

    const vault = scanVault(tmpDir);
    const graph = buildGraph(vault);

    const alphaNode = graph.nodes.find((n) => n.name === "alpha");
    const betaNode = graph.nodes.find((n) => n.name === "beta");
    const gammaNode = graph.nodes.find((n) => n.name === "gamma");

    // alpha: outgoing to beta (1) + outgoing to gamma (1) + incoming from beta (1) = 3
    expect(alphaNode!.connections).toBe(3);
    // beta: incoming from alpha (1) + outgoing to alpha (1) = 2
    expect(betaNode!.connections).toBe(2);
    // gamma: incoming from alpha (1) = 1
    expect(gammaNode!.connections).toBe(1);
  });

  it("sorts nodes by connection count descending", () => {
    createNote("alpha", "# Alpha\nLinks to [[beta]] and [[gamma]]");
    createNote("beta", "# Beta\nLinks to [[alpha]]");
    createNote("gamma", "# Gamma\nNo links here");

    const vault = scanVault(tmpDir);
    const graph = buildGraph(vault);

    const connections = graph.nodes.map((n) => n.connections);
    for (let i = 1; i < connections.length; i++) {
      expect(connections[i]! <= connections[i - 1]!).toBe(true);
    }

    // Most connected first
    expect(graph.nodes[0]!.name).toBe("alpha");
  });

  it("ignores links to non-existent notes", () => {
    createNote("alpha", "# Alpha\nLinks to [[beta]] and [[nonexistent]]");
    createNote("beta", "# Beta");

    const vault = scanVault(tmpDir);
    const graph = buildGraph(vault);

    // Only alpha -> beta should exist, nonexistent is ignored
    expect(graph.edges).toHaveLength(1);
    expect(graph.edges[0]).toEqual({ from: "alpha", to: "beta" });
  });
});

describe("buildLocalGraph", () => {
  it("returns empty graph for non-existent center note", () => {
    createNote("alpha", "# Alpha");

    const vault = scanVault(tmpDir);
    const graph = buildLocalGraph(vault, "nonexistent");

    expect(graph.nodes).toHaveLength(0);
    expect(graph.edges).toHaveLength(0);
  });

  it("includes center note and notes it links to", () => {
    createNote("alpha", "# Alpha\nLinks to [[beta]] and [[gamma]]");
    createNote("beta", "# Beta");
    createNote("gamma", "# Gamma");
    createNote("delta", "# Delta"); // not linked, should be excluded

    const vault = scanVault(tmpDir);
    const graph = buildLocalGraph(vault, "alpha");

    const names = graph.nodes.map((n) => n.name);
    expect(names).toContain("alpha");
    expect(names).toContain("beta");
    expect(names).toContain("gamma");
    expect(names).not.toContain("delta");

    expect(graph.edges).toContainEqual({ from: "alpha", to: "beta" });
    expect(graph.edges).toContainEqual({ from: "alpha", to: "gamma" });
  });

  it("includes notes that link TO the center", () => {
    createNote("alpha", "# Alpha\nNo outgoing links");
    createNote("beta", "# Beta\nLinks to [[alpha]]");
    createNote("gamma", "# Gamma\nLinks to [[alpha]]");
    createNote("delta", "# Delta\nNo links to alpha");

    const vault = scanVault(tmpDir);
    const graph = buildLocalGraph(vault, "alpha");

    const names = graph.nodes.map((n) => n.name);
    expect(names).toContain("alpha");
    expect(names).toContain("beta");
    expect(names).toContain("gamma");
    expect(names).not.toContain("delta");

    expect(graph.edges).toContainEqual({ from: "beta", to: "alpha" });
    expect(graph.edges).toContainEqual({ from: "gamma", to: "alpha" });
  });

  it("center note is first in nodes array", () => {
    createNote("alpha", "# Alpha\nLinks to [[beta]]");
    createNote("beta", "# Beta\nLinks to [[alpha]] and [[gamma]]");
    createNote("gamma", "# Gamma\nLinks to [[beta]]");

    const vault = scanVault(tmpDir);
    const graph = buildLocalGraph(vault, "beta");

    expect(graph.nodes[0]!.name).toBe("beta");
  });
});

describe("renderGraphASCII", () => {
  it("returns empty graph message for no nodes", () => {
    const result = renderGraphASCII({ nodes: [], edges: [] }, 40, 20);

    expect(result).toEqual(["(empty graph)"]);
  });

  it("renders nodes as text in canvas", () => {
    createNote("alpha", "# Alpha\nLinks to [[beta]]");
    createNote("beta", "# Beta");

    const vault = scanVault(tmpDir);
    const graph = buildGraph(vault);

    const lines = renderGraphASCII(graph, 60, 20);

    expect(lines.length).toBe(20);
    expect(lines.every((line) => line.length === 60)).toBe(true);

    // The canvas should contain the node names somewhere
    const combined = lines.join("\n");
    expect(combined).toContain("alpha");
    expect(combined).toContain("beta");
  });
});
