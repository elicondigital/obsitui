import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { readObsidianConfig } from "../src/lib/obsidian-config.js";

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "obsitui-obsidian-config-test-"));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function writeConfig(relativePath: string, data: object) {
  const fullPath = path.join(tmpDir, relativePath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, JSON.stringify(data));
}

describe("readObsidianConfig", () => {
  it("returns all nulls when no .obsidian directory exists", () => {
    const config = readObsidianConfig(tmpDir);
    expect(config).toEqual({
      dailyNotesFolder: null,
      dailyNotesFormat: null,
      newFileLocation: null,
      templatesFolder: null,
    });
  });

  it("returns all nulls when .obsidian exists but is empty", () => {
    fs.mkdirSync(path.join(tmpDir, ".obsidian"));
    const config = readObsidianConfig(tmpDir);
    expect(config).toEqual({
      dailyNotesFolder: null,
      dailyNotesFormat: null,
      newFileLocation: null,
      templatesFolder: null,
    });
  });

  it("reads daily notes folder from daily-notes.json", () => {
    writeConfig(".obsidian/daily-notes.json", { folder: "Journal" });
    const config = readObsidianConfig(tmpDir);
    expect(config.dailyNotesFolder).toBe("Journal");
  });

  it("reads daily notes format from daily-notes.json", () => {
    writeConfig(".obsidian/daily-notes.json", { format: "YYYY-MM-DD" });
    const config = readObsidianConfig(tmpDir);
    expect(config.dailyNotesFormat).toBe("YYYY-MM-DD");
  });

  it("falls back to periodic-notes plugin for daily folder", () => {
    writeConfig(".obsidian/plugins/periodic-notes/data.json", {
      daily: { folder: "PeriodicDaily", format: "YYYY/MM-DD" },
    });
    const config = readObsidianConfig(tmpDir);
    expect(config.dailyNotesFolder).toBe("PeriodicDaily");
    expect(config.dailyNotesFormat).toBe("YYYY/MM-DD");
  });

  it("daily-notes.json takes priority over periodic-notes", () => {
    writeConfig(".obsidian/daily-notes.json", { folder: "DailyNotes" });
    writeConfig(".obsidian/plugins/periodic-notes/data.json", {
      daily: { folder: "PeriodicDaily", format: "YYYY/MM-DD" },
    });
    const config = readObsidianConfig(tmpDir);
    expect(config.dailyNotesFolder).toBe("DailyNotes");
  });

  it("reads new file location from app.json", () => {
    writeConfig(".obsidian/app.json", { newFileFolderPath: "Inbox" });
    const config = readObsidianConfig(tmpDir);
    expect(config.newFileLocation).toBe("Inbox");
  });

  it("reads templates folder from templates.json", () => {
    writeConfig(".obsidian/templates.json", { folder: "Templates" });
    const config = readObsidianConfig(tmpDir);
    expect(config.templatesFolder).toBe("Templates");
  });

  it("falls back to templater-obsidian plugin for templates folder", () => {
    writeConfig(".obsidian/plugins/templater-obsidian/data.json", {
      templates_folder: "MyTemplates",
    });
    const config = readObsidianConfig(tmpDir);
    expect(config.templatesFolder).toBe("MyTemplates");
  });

  it("handles malformed JSON gracefully", () => {
    fs.mkdirSync(path.join(tmpDir, ".obsidian"), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, ".obsidian", "daily-notes.json"), "{bad json");
    fs.writeFileSync(path.join(tmpDir, ".obsidian", "app.json"), "not json at all");
    fs.writeFileSync(path.join(tmpDir, ".obsidian", "templates.json"), "{{{}}}");
    const config = readObsidianConfig(tmpDir);
    expect(config).toEqual({
      dailyNotesFolder: null,
      dailyNotesFormat: null,
      newFileLocation: null,
      templatesFolder: null,
    });
  });
});
