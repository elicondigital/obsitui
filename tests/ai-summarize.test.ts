import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { getCachedSummary } from "../src/lib/ai/summarize.js";

describe("AI Summarize", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "obsitui-ai-summary-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  describe("getCachedSummary", () => {
    it("returns null when no cache exists", () => {
      const result = getCachedSummary(tmpDir, "note.md", "some content");
      expect(result).toBeNull();
    });

    it("returns cached summary when content hash matches", () => {
      const dir = path.join(tmpDir, ".obsitui-index");
      fs.mkdirSync(dir, { recursive: true });

      const content = "test content for summary";
      // MD5 of "test content for summary"
      const crypto = require("node:crypto");
      const hash = crypto.createHash("md5").update(content).digest("hex");

      const cache = {
        "note.md": {
          hash,
          summary: "This is a cached summary.",
        },
      };

      fs.writeFileSync(
        path.join(dir, "summaries.json"),
        JSON.stringify(cache),
      );

      const result = getCachedSummary(tmpDir, "note.md", content);
      expect(result).toBe("This is a cached summary.");
    });

    it("returns null when content has changed", () => {
      const dir = path.join(tmpDir, ".obsitui-index");
      fs.mkdirSync(dir, { recursive: true });

      const cache = {
        "note.md": {
          hash: "old-hash-that-no-longer-matches",
          summary: "Stale summary.",
        },
      };

      fs.writeFileSync(
        path.join(dir, "summaries.json"),
        JSON.stringify(cache),
      );

      const result = getCachedSummary(tmpDir, "note.md", "different content");
      expect(result).toBeNull();
    });

    it("returns null for different note path", () => {
      const dir = path.join(tmpDir, ".obsitui-index");
      fs.mkdirSync(dir, { recursive: true });

      const cache = {
        "other.md": {
          hash: "abc",
          summary: "Other note summary.",
        },
      };

      fs.writeFileSync(
        path.join(dir, "summaries.json"),
        JSON.stringify(cache),
      );

      const result = getCachedSummary(tmpDir, "note.md", "content");
      expect(result).toBeNull();
    });

    it("handles corrupt cache gracefully", () => {
      const dir = path.join(tmpDir, ".obsitui-index");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "summaries.json"), "not json{{{");

      const result = getCachedSummary(tmpDir, "note.md", "content");
      expect(result).toBeNull();
    });
  });
});
