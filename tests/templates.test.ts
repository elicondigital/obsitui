import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import {
  findTemplatesFolder,
  listTemplates,
  readTemplate,
  applyTemplateVariables,
} from "../src/lib/templates.js";

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "obsitui-tmpl-test-"));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("findTemplatesFolder", () => {
  it("returns null when no templates folder exists", () => {
    expect(findTemplatesFolder(tmpDir)).toBeNull();
  });

  it("detects Templates/ folder", () => {
    fs.mkdirSync(path.join(tmpDir, "Templates"));
    expect(findTemplatesFolder(tmpDir)).toBe("Templates");
  });

  it("detects templates folder (case-insensitive filesystem may match 'Templates')", () => {
    fs.mkdirSync(path.join(tmpDir, "templates"));
    const result = findTemplatesFolder(tmpDir);
    // On case-insensitive filesystems (macOS), "Templates" may match first
    expect(result?.toLowerCase()).toBe("templates");
  });

  it("reads from Obsidian config if available", () => {
    // Create .obsidian/templates.json
    const obsDir = path.join(tmpDir, ".obsidian");
    fs.mkdirSync(obsDir, { recursive: true });
    fs.writeFileSync(
      path.join(obsDir, "templates.json"),
      JSON.stringify({ folder: "My Templates" }),
    );
    // Create the folder so it's found
    fs.mkdirSync(path.join(tmpDir, "My Templates"));

    expect(findTemplatesFolder(tmpDir)).toBe("My Templates");
  });
});

describe("listTemplates", () => {
  it("returns empty array when no templates folder", () => {
    expect(listTemplates(tmpDir)).toEqual([]);
  });

  it("lists .md files in templates folder", () => {
    const tplDir = path.join(tmpDir, "Templates");
    fs.mkdirSync(tplDir);
    fs.writeFileSync(path.join(tplDir, "meeting.md"), "# Meeting\n");
    fs.writeFileSync(path.join(tplDir, "project.md"), "# Project\n");
    fs.writeFileSync(path.join(tplDir, "readme.txt"), "not a template");

    const templates = listTemplates(tmpDir);
    expect(templates).toHaveLength(2);
    expect(templates.map((t) => t.name).sort()).toEqual(["meeting", "project"]);
  });

  it("returns templates sorted by name", () => {
    const tplDir = path.join(tmpDir, "Templates");
    fs.mkdirSync(tplDir);
    fs.writeFileSync(path.join(tplDir, "zebra.md"), "z");
    fs.writeFileSync(path.join(tplDir, "alpha.md"), "a");
    fs.writeFileSync(path.join(tplDir, "beta.md"), "b");

    const templates = listTemplates(tmpDir);
    expect(templates.map((t) => t.name)).toEqual(["alpha", "beta", "zebra"]);
  });
});

describe("readTemplate", () => {
  it("reads template content", () => {
    const tplDir = path.join(tmpDir, "Templates");
    fs.mkdirSync(tplDir);
    const content = "# {{title}}\n\nCreated: {{date}}";
    fs.writeFileSync(path.join(tplDir, "test.md"), content);

    expect(readTemplate(path.join(tplDir, "test.md"))).toBe(content);
  });
});

describe("applyTemplateVariables", () => {
  it("replaces {{title}}", () => {
    const result = applyTemplateVariables("# {{title}}", "My Note");
    expect(result).toBe("# My Note");
  });

  it("replaces {{date}} with YYYY-MM-DD", () => {
    const result = applyTemplateVariables("date: {{date}}", "note");
    // Should match YYYY-MM-DD format
    expect(result).toMatch(/^date: \d{4}-\d{2}-\d{2}$/);
  });

  it("replaces {{time}} with HH:MM", () => {
    const result = applyTemplateVariables("time: {{time}}", "note");
    expect(result).toMatch(/^time: \d{2}:\d{2}$/);
  });

  it("is case-insensitive for variable names", () => {
    const result = applyTemplateVariables("{{Title}} and {{TITLE}}", "Test");
    expect(result).toBe("Test and Test");
  });

  it("handles multiple replacements", () => {
    const template = "# {{title}}\ndate: {{date}}\ntime: {{time}}\n{{title}} notes";
    const result = applyTemplateVariables(template, "Meeting");
    expect(result).toContain("# Meeting");
    expect(result).toContain("Meeting notes");
    expect(result).toMatch(/date: \d{4}-\d{2}-\d{2}/);
  });

  it("leaves unknown variables unchanged", () => {
    const result = applyTemplateVariables("{{unknown}}", "note");
    expect(result).toBe("{{unknown}}");
  });
});
