import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { hasEmbeddingIndex, findSimilarNotes } from "../src/lib/ai/embeddings.js";
import type { VaultNote } from "../src/lib/vault.js";

describe("AI Embeddings", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "obsitui-ai-embed-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const makeNote = (name: string, content: string): VaultNote => ({
    path: path.join(tmpDir, `${name}.md`),
    relativePath: `${name}.md`,
    name,
    content,
  });

  describe("hasEmbeddingIndex", () => {
    it("returns false when no index exists", () => {
      expect(hasEmbeddingIndex(tmpDir)).toBe(false);
    });

    it("returns false for empty index", () => {
      const dir = path.join(tmpDir, ".obsitui-index");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        path.join(dir, "embeddings.json"),
        JSON.stringify({ version: 1, model: "test", dimension: 3, entries: [] }),
      );
      expect(hasEmbeddingIndex(tmpDir)).toBe(false);
    });

    it("returns true for non-empty index", () => {
      const dir = path.join(tmpDir, ".obsitui-index");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        path.join(dir, "embeddings.json"),
        JSON.stringify({
          version: 1,
          model: "test",
          dimension: 3,
          entries: [{ path: "test.md", hash: "abc", vector: [0.1, 0.2, 0.3] }],
        }),
      );
      expect(hasEmbeddingIndex(tmpDir)).toBe(true);
    });

    it("returns false for corrupt index", () => {
      const dir = path.join(tmpDir, ".obsitui-index");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "embeddings.json"), "corrupt{{{");
      expect(hasEmbeddingIndex(tmpDir)).toBe(false);
    });

    it("returns false for wrong version", () => {
      const dir = path.join(tmpDir, ".obsitui-index");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        path.join(dir, "embeddings.json"),
        JSON.stringify({
          version: 999,
          model: "test",
          dimension: 3,
          entries: [{ path: "test.md", hash: "abc", vector: [0.1, 0.2, 0.3] }],
        }),
      );
      expect(hasEmbeddingIndex(tmpDir)).toBe(false);
    });
  });

  describe("findSimilarNotes", () => {
    it("returns empty when no index exists", () => {
      const note = makeNote("test", "hello");
      expect(findSimilarNotes(tmpDir, "test.md", [note])).toEqual([]);
    });

    it("returns similar notes ranked by cosine similarity", () => {
      const dir = path.join(tmpDir, ".obsitui-index");
      fs.mkdirSync(dir, { recursive: true });

      // Create notes with known vectors
      const notes = [
        makeNote("target", "target content"),
        makeNote("similar", "similar content"),
        makeNote("different", "different content"),
      ];

      fs.writeFileSync(
        path.join(dir, "embeddings.json"),
        JSON.stringify({
          version: 1,
          model: "test",
          dimension: 3,
          entries: [
            { path: "target.md", hash: "a", vector: [1.0, 0.0, 0.0] },
            { path: "similar.md", hash: "b", vector: [0.9, 0.1, 0.0] },
            { path: "different.md", hash: "c", vector: [0.0, 0.0, 1.0] },
          ],
        }),
      );

      const results = findSimilarNotes(tmpDir, "target.md", notes);
      expect(results.length).toBe(2);
      expect(results[0]!.note.name).toBe("similar");
      expect(results[1]!.note.name).toBe("different");
      expect(results[0]!.score).toBeGreaterThan(results[1]!.score);
    });

    it("excludes self from results", () => {
      const dir = path.join(tmpDir, ".obsitui-index");
      fs.mkdirSync(dir, { recursive: true });

      const notes = [makeNote("test", "content")];

      fs.writeFileSync(
        path.join(dir, "embeddings.json"),
        JSON.stringify({
          version: 1,
          model: "test",
          dimension: 3,
          entries: [
            { path: "test.md", hash: "a", vector: [1.0, 0.0, 0.0] },
          ],
        }),
      );

      const results = findSimilarNotes(tmpDir, "test.md", notes);
      expect(results.length).toBe(0);
    });

    it("respects maxResults", () => {
      const dir = path.join(tmpDir, ".obsitui-index");
      fs.mkdirSync(dir, { recursive: true });

      const notes = [
        makeNote("target", "t"),
        makeNote("a", "a"),
        makeNote("b", "b"),
        makeNote("c", "c"),
      ];

      fs.writeFileSync(
        path.join(dir, "embeddings.json"),
        JSON.stringify({
          version: 1,
          model: "test",
          dimension: 3,
          entries: [
            { path: "target.md", hash: "t", vector: [1.0, 0.0, 0.0] },
            { path: "a.md", hash: "a", vector: [0.9, 0.1, 0.0] },
            { path: "b.md", hash: "b", vector: [0.5, 0.5, 0.0] },
            { path: "c.md", hash: "c", vector: [0.0, 0.0, 1.0] },
          ],
        }),
      );

      const results = findSimilarNotes(tmpDir, "target.md", notes, 1);
      expect(results.length).toBe(1);
      expect(results[0]!.note.name).toBe("a");
    });

    it("returns empty when target note not in index", () => {
      const dir = path.join(tmpDir, ".obsitui-index");
      fs.mkdirSync(dir, { recursive: true });

      const notes = [makeNote("other", "content")];

      fs.writeFileSync(
        path.join(dir, "embeddings.json"),
        JSON.stringify({
          version: 1,
          model: "test",
          dimension: 3,
          entries: [
            { path: "other.md", hash: "a", vector: [1.0, 0.0, 0.0] },
          ],
        }),
      );

      const results = findSimilarNotes(tmpDir, "nonexistent.md", notes);
      expect(results.length).toBe(0);
    });
  });
});
