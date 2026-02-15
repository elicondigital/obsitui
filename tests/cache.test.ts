import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { VaultIndex } from "../src/lib/cache.js";
import { scanVault, flattenNotes } from "../src/lib/vault.js";
import type { ContentSearchResult } from "../src/lib/cache.js";

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "obsitui-cache-test-"));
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

describe("VaultIndex", () => {
  it("constructor builds index from vault", () => {
    createNote("alpha", "---\ntags: [project, work]\n---\n# Alpha\nLinks to [[beta]]");
    createNote("beta", "---\ntags: [project]\n---\n# Beta\nSome beta content");

    const vault = scanVault(tmpDir);
    const index = new VaultIndex(vault);

    // Index should have tags and backlinks populated
    expect(index.getTags().length).toBeGreaterThan(0);
    expect(index.getBacklinks("beta").length).toBeGreaterThan(0);
  });

  it("getTags returns tags sorted by count descending", () => {
    createNote("alpha", "---\ntags: [project, work]\n---\n# Alpha\nLinks to [[beta]]");
    createNote("beta", "---\ntags: [project]\n---\n# Beta\nSome beta content");
    createNote("gamma", "# Gamma\nNo tags here but mentions work stuff work");

    const vault = scanVault(tmpDir);
    const index = new VaultIndex(vault);
    const tags = index.getTags();

    expect(tags.length).toBeGreaterThanOrEqual(2);
    // "project" appears in alpha + beta (count 2), "work" appears in alpha only (count 1)
    expect(tags[0]!.tag).toBe("project");
    expect(tags[0]!.count).toBe(2);
    expect(tags[1]!.tag).toBe("work");
    expect(tags[1]!.count).toBe(1);

    // Verify sorted order: each count >= next count
    for (let i = 0; i < tags.length - 1; i++) {
      expect(tags[i]!.count).toBeGreaterThanOrEqual(tags[i + 1]!.count);
    }
  });

  it("getNotesForTag returns notes with a specific tag", () => {
    createNote("alpha", "---\ntags: [project, work]\n---\n# Alpha");
    createNote("beta", "---\ntags: [project]\n---\n# Beta");
    createNote("gamma", "# Gamma\nNo tags");

    const vault = scanVault(tmpDir);
    const index = new VaultIndex(vault);

    const projectNotes = index.getNotesForTag("project");
    expect(projectNotes).toHaveLength(2);
    const names = projectNotes.map((n) => n.name).sort();
    expect(names).toEqual(["alpha", "beta"]);

    const workNotes = index.getNotesForTag("work");
    expect(workNotes).toHaveLength(1);
    expect(workNotes[0]!.name).toBe("alpha");
  });

  it("getNotesForTag returns empty array for unknown tag", () => {
    createNote("alpha", "---\ntags: [project]\n---\n# Alpha");

    const vault = scanVault(tmpDir);
    const index = new VaultIndex(vault);

    const notes = index.getNotesForTag("nonexistent");
    expect(notes).toEqual([]);
  });

  it("getBacklinks finds notes that link to a target", () => {
    createNote("alpha", "# Alpha\nLinks to [[beta]] here");
    createNote("beta", "# Beta\nSome content");
    createNote("gamma", "# Gamma\nAlso links to [[beta]] somewhere");

    const vault = scanVault(tmpDir);
    const index = new VaultIndex(vault);

    const backlinks = index.getBacklinks("beta");
    expect(backlinks).toHaveLength(2);

    const sourceNames = backlinks.map((bl) => bl.source.name).sort();
    expect(sourceNames).toEqual(["alpha", "gamma"]);

    // Each backlink should have context
    for (const bl of backlinks) {
      expect(bl.context).toBeTruthy();
      expect(bl.context).toContain("[[beta]]");
    }
  });

  it("getBacklinks returns empty array for note with no inbound links", () => {
    createNote("alpha", "# Alpha\nLinks to [[beta]]");
    createNote("beta", "# Beta\nNo outgoing links");

    const vault = scanVault(tmpDir);
    const index = new VaultIndex(vault);

    const backlinks = index.getBacklinks("alpha");
    expect(backlinks).toEqual([]);
  });

  it("searchContent finds notes containing query text", () => {
    createNote("alpha", "# Alpha\nThis note has special keyword here");
    createNote("beta", "# Beta\nNothing interesting");

    const vault = scanVault(tmpDir);
    const index = new VaultIndex(vault);

    const results = index.searchContent("special keyword");
    expect(results).toHaveLength(1);
    expect(results[0]!.note.name).toBe("alpha");
    expect(results[0]!.matches.length).toBeGreaterThan(0);
    expect(results[0]!.matches[0]!.line).toContain("special keyword");
  });

  it("searchContent returns empty array for no matches", () => {
    createNote("alpha", "# Alpha\nSome content");
    createNote("beta", "# Beta\nOther content");

    const vault = scanVault(tmpDir);
    const index = new VaultIndex(vault);

    const results = index.searchContent("zzz_nonexistent_zzz");
    expect(results).toEqual([]);
  });

  it("searchContent returns results sorted by match count descending", () => {
    createNote("alpha", "# Alpha\nwork is good\nwork is great\nwork is fine");
    createNote("beta", "# Beta\nwork once");
    createNote("gamma", "# Gamma\nwork here\nwork there");

    const vault = scanVault(tmpDir);
    const index = new VaultIndex(vault);

    const results = index.searchContent("work");
    expect(results).toHaveLength(3);

    // alpha has 3 matches, gamma has 2, beta has 1
    expect(results[0]!.matches.length).toBe(3);
    expect(results[1]!.matches.length).toBe(2);
    expect(results[2]!.matches.length).toBe(1);

    // Verify sorted order
    for (let i = 0; i < results.length - 1; i++) {
      expect(results[i]!.matches.length).toBeGreaterThanOrEqual(
        results[i + 1]!.matches.length,
      );
    }
  });

  it("rebuild updates index with new vault state", () => {
    createNote("alpha", "---\ntags: [old]\n---\n# Alpha");

    const vault = scanVault(tmpDir);
    const index = new VaultIndex(vault);

    expect(index.getTags()).toHaveLength(1);
    expect(index.getTags()[0]!.tag).toBe("old");
    expect(index.searchContent("bravo")).toEqual([]);

    // Add a new note and rebuild
    createNote("bravo", "---\ntags: [new, fresh]\n---\n# Bravo\nNew bravo content");
    const updatedVault = scanVault(tmpDir);
    index.rebuild(updatedVault);

    // Tags should now include the new ones
    const tags = index.getTags();
    const tagNames = tags.map((t) => t.tag);
    expect(tagNames).toContain("new");
    expect(tagNames).toContain("fresh");

    // Old tag should still be present
    expect(tagNames).toContain("old");

    // Search should find the new note
    const results = index.searchContent("bravo");
    expect(results).toHaveLength(1);
    expect(results[0]!.note.name).toBe("bravo");
  });

  it("updateNote incrementally re-indexes a single changed note", () => {
    createNote("alpha", "---\ntags: [old]\n---\n# Alpha\nLinks to [[beta]]");
    createNote("beta", "# Beta\nSome content");

    const vault = scanVault(tmpDir);
    const index = new VaultIndex(vault);

    expect(index.getTags().map((t) => t.tag)).toContain("old");
    expect(index.getBacklinks("beta")).toHaveLength(1);

    // Modify alpha on disk
    const alphaPath = path.join(tmpDir, "alpha.md");
    fs.writeFileSync(alphaPath, "---\ntags: [new]\n---\n# Alpha\nUpdated, links to [[gamma]]");

    // Rescan to get updated note object
    const vault2 = scanVault(tmpDir);
    const updatedAlpha = flattenNotes(vault2).find((n) => n.name === "alpha")!;

    index.updateNote(updatedAlpha);

    // Old tag should be gone (only alpha had it), new tag present
    const tagNames = index.getTags().map((t) => t.tag);
    expect(tagNames).not.toContain("old");
    expect(tagNames).toContain("new");

    // Old backlink to beta should be gone, new one to gamma should exist
    expect(index.getBacklinks("beta")).toHaveLength(0);
    expect(index.getBacklinks("gamma")).toHaveLength(1);
  });

  it("updateNote adds a new note to the index", () => {
    createNote("alpha", "# Alpha");

    const vault = scanVault(tmpDir);
    const index = new VaultIndex(vault);

    expect(index.searchContent("bravo")).toEqual([]);

    // Create new note on disk
    createNote("bravo", "---\ntags: [fresh]\n---\n# Bravo\nNew bravo content");

    const vault2 = scanVault(tmpDir);
    const bravo = flattenNotes(vault2).find((n) => n.name === "bravo")!;

    index.updateNote(bravo);

    expect(index.searchContent("bravo")).toHaveLength(1);
    expect(index.getTags().map((t) => t.tag)).toContain("fresh");
  });

  it("removeNote removes a note from the index", () => {
    createNote("alpha", "---\ntags: [shared]\n---\n# Alpha\nLinks to [[beta]]");
    createNote("beta", "---\ntags: [shared]\n---\n# Beta");

    const vault = scanVault(tmpDir);
    const index = new VaultIndex(vault);

    expect(index.getBacklinks("beta")).toHaveLength(1);
    expect(index.getNotesForTag("shared")).toHaveLength(2);

    const alphaPath = path.join(tmpDir, "alpha.md");
    index.removeNote(alphaPath);

    expect(index.getBacklinks("beta")).toHaveLength(0);
    expect(index.getNotesForTag("shared")).toHaveLength(1);
    expect(index.searchContent("Alpha")).toEqual([]);
  });
});
