import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { saveConversation, loadChatHistory, loadConversation, deleteConversation } from "../src/lib/ai/chat-history.js";

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "chat-history-test-"));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("chat history", () => {
  it("returns empty array when no history exists", () => {
    const history = loadChatHistory(tmpDir);
    expect(history).toEqual([]);
  });

  it("saves a new conversation and returns an ID", () => {
    const messages = [
      { role: "user" as const, content: "Hello" },
      { role: "assistant" as const, content: "Hi there!" },
    ];
    const id = saveConversation(tmpDir, messages, null);
    expect(id).toBeTruthy();
    expect(id.startsWith("chat-")).toBe(true);
  });

  it("loads saved conversations", () => {
    const messages = [
      { role: "user" as const, content: "What is Obsidian?" },
      { role: "assistant" as const, content: "A note-taking app." },
    ];
    saveConversation(tmpDir, messages, null);

    const history = loadChatHistory(tmpDir);
    expect(history).toHaveLength(1);
    expect(history[0]!.messages).toEqual(messages);
    expect(history[0]!.title).toContain("What is Obsidian?");
  });

  it("updates an existing conversation", () => {
    const messages1 = [{ role: "user" as const, content: "Hello" }];
    const id = saveConversation(tmpDir, messages1, null);

    const messages2 = [
      ...messages1,
      { role: "assistant" as const, content: "Hi!" },
      { role: "user" as const, content: "How are you?" },
    ];
    const updatedId = saveConversation(tmpDir, messages2, id);
    expect(updatedId).toBe(id);

    const history = loadChatHistory(tmpDir);
    expect(history).toHaveLength(1);
    expect(history[0]!.messages).toHaveLength(3);
  });

  it("loads a specific conversation by ID", () => {
    const messages = [{ role: "user" as const, content: "Test" }];
    const id = saveConversation(tmpDir, messages, null);

    const conv = loadConversation(tmpDir, id);
    expect(conv).not.toBeNull();
    expect(conv!.id).toBe(id);
    expect(conv!.messages).toEqual(messages);
  });

  it("returns null for non-existent conversation ID", () => {
    const conv = loadConversation(tmpDir, "non-existent");
    expect(conv).toBeNull();
  });

  it("deletes a conversation", () => {
    const id = saveConversation(tmpDir, [{ role: "user" as const, content: "Test" }], null);
    deleteConversation(tmpDir, id);
    const history = loadChatHistory(tmpDir);
    expect(history).toHaveLength(0);
  });

  it("stores multiple conversations in most-recent-first order", () => {
    saveConversation(tmpDir, [{ role: "user" as const, content: "First" }], null);
    saveConversation(tmpDir, [{ role: "user" as const, content: "Second" }], null);
    saveConversation(tmpDir, [{ role: "user" as const, content: "Third" }], null);

    const history = loadChatHistory(tmpDir);
    expect(history).toHaveLength(3);
    expect(history[0]!.title).toContain("Third");
    expect(history[2]!.title).toContain("First");
  });

  it("generates title from first user message", () => {
    const messages = [
      { role: "assistant" as const, content: "Intro" },
      { role: "user" as const, content: "What are the key principles of note-taking?" },
    ];
    saveConversation(tmpDir, messages, null);
    const history = loadChatHistory(tmpDir);
    expect(history[0]!.title).toContain("key principles");
  });

  it("creates .obsitui-index directory if needed", () => {
    const indexDir = path.join(tmpDir, ".obsitui-index");
    expect(fs.existsSync(indexDir)).toBe(false);
    saveConversation(tmpDir, [{ role: "user" as const, content: "Test" }], null);
    expect(fs.existsSync(indexDir)).toBe(true);
  });
});
