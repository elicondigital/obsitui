import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { captureToInbox } from "../src/lib/capture.js";

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "capture-test-"));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("captureToInbox", () => {
  it("creates Inbox.md when it doesn't exist", () => {
    captureToInbox(tmpDir, "My thought");
    const inboxPath = path.join(tmpDir, "Inbox.md");
    expect(fs.existsSync(inboxPath)).toBe(true);
    const content = fs.readFileSync(inboxPath, "utf-8");
    expect(content).toContain("# Inbox");
    expect(content).toContain("My thought");
    expect(content).toContain("tags: [inbox]");
  });

  it("appends to existing Inbox.md", () => {
    const inboxPath = path.join(tmpDir, "Inbox.md");
    fs.writeFileSync(inboxPath, "# Inbox\n\n- existing entry\n", "utf-8");

    captureToInbox(tmpDir, "New thought");
    const content = fs.readFileSync(inboxPath, "utf-8");
    expect(content).toContain("existing entry");
    expect(content).toContain("New thought");
  });

  it("adds timestamp to entry", () => {
    captureToInbox(tmpDir, "Timestamped thought");
    const content = fs.readFileSync(path.join(tmpDir, "Inbox.md"), "utf-8");
    // Should match pattern - [HH:MM]
    expect(content).toMatch(/- \[\d{2}:\d{2}\] Timestamped thought/);
  });

  it("handles multiple captures", () => {
    captureToInbox(tmpDir, "First");
    captureToInbox(tmpDir, "Second");
    captureToInbox(tmpDir, "Third");
    const content = fs.readFileSync(path.join(tmpDir, "Inbox.md"), "utf-8");
    expect(content).toContain("First");
    expect(content).toContain("Second");
    expect(content).toContain("Third");
  });

  it("returns the inbox file path", () => {
    const result = captureToInbox(tmpDir, "Test");
    expect(result).toBe(path.join(tmpDir, "Inbox.md"));
  });
});
