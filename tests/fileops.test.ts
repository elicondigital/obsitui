import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { addTagToFrontmatter, appendLinkToNote } from "../src/lib/fileops.js";

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fileops-test-"));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function writeNote(name: string, content: string): string {
  const filePath = path.join(tmpDir, name);
  fs.writeFileSync(filePath, content, "utf-8");
  return filePath;
}

describe("addTagToFrontmatter", () => {
  it("adds a tag to existing frontmatter tags array", () => {
    const fp = writeNote("test.md", `---\ntags: [existing]\n---\n\n# Hello\n`);
    const added = addTagToFrontmatter(fp, "new-tag");
    expect(added).toBe(true);
    const content = fs.readFileSync(fp, "utf-8");
    expect(content).toContain("new-tag");
    expect(content).toContain("existing");
  });

  it("creates tags array when frontmatter has no tags", () => {
    const fp = writeNote("test.md", `---\ncreated: 2025-01-01\n---\n\n# Hello\n`);
    const added = addTagToFrontmatter(fp, "first-tag");
    expect(added).toBe(true);
    const content = fs.readFileSync(fp, "utf-8");
    expect(content).toContain("first-tag");
  });

  it("creates frontmatter when note has none", () => {
    const fp = writeNote("test.md", `# Hello\n\nSome content.\n`);
    const added = addTagToFrontmatter(fp, "new-tag");
    expect(added).toBe(true);
    const content = fs.readFileSync(fp, "utf-8");
    expect(content).toContain("---");
    expect(content).toContain("new-tag");
  });

  it("returns false when tag already exists", () => {
    const fp = writeNote("test.md", `---\ntags: [existing]\n---\n\n# Hello\n`);
    const added = addTagToFrontmatter(fp, "existing");
    expect(added).toBe(false);
  });

  it("strips leading # from tag", () => {
    const fp = writeNote("test.md", `---\ntags: []\n---\n\n# Hello\n`);
    addTagToFrontmatter(fp, "#my-tag");
    const content = fs.readFileSync(fp, "utf-8");
    expect(content).toContain("my-tag");
    expect(content).not.toContain("##");
  });

  it("handles comma-separated tags string", () => {
    const fp = writeNote("test.md", `---\ntags: alpha, beta\n---\n\n# Hello\n`);
    const added = addTagToFrontmatter(fp, "gamma");
    expect(added).toBe(true);
    const content = fs.readFileSync(fp, "utf-8");
    expect(content).toContain("gamma");
  });
});

describe("appendLinkToNote", () => {
  it("appends a wiki-link under a new Related section", () => {
    const fp = writeNote("test.md", `---\ntags: []\n---\n\n# Hello\n\nSome content.\n`);
    appendLinkToNote(fp, "Other Note");
    const content = fs.readFileSync(fp, "utf-8");
    expect(content).toContain("## Related");
    expect(content).toContain("- [[Other Note]]");
  });

  it("appends under existing Related section", () => {
    const fp = writeNote("test.md", `# Hello\n\n## Related\n\n- [[First]]\n`);
    appendLinkToNote(fp, "Second");
    const content = fs.readFileSync(fp, "utf-8");
    expect(content).toContain("- [[First]]");
    expect(content).toContain("- [[Second]]");
  });

  it("appends under existing See also section", () => {
    const fp = writeNote("test.md", `# Hello\n\n## See also\n\n- [[Alpha]]\n`);
    appendLinkToNote(fp, "Beta");
    const content = fs.readFileSync(fp, "utf-8");
    expect(content).toContain("- [[Beta]]");
  });

  it("does not duplicate an existing link", () => {
    const fp = writeNote("test.md", `# Hello\n\nSome text with [[Target]] in it.\n`);
    appendLinkToNote(fp, "Target");
    const content = fs.readFileSync(fp, "utf-8");
    // Should not have a Related section since link already exists
    expect(content).not.toContain("## Related");
  });

  it("handles note with no content gracefully", () => {
    const fp = writeNote("test.md", ``);
    appendLinkToNote(fp, "Link");
    const content = fs.readFileSync(fp, "utf-8");
    expect(content).toContain("[[Link]]");
  });
});
