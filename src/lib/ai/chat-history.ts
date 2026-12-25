/**
 * Persistent AI chat history.
 * Stores conversations in .obsitui-index/chats.json
 */

import * as fs from "node:fs";
import * as path from "node:path";
import type { ChatMessage } from "./provider.js";

/** A line in the chat panel: a message, or a note about what the AI did. */
export type ChatEntry = ChatMessage | { role: "activity"; content: string; isError?: boolean };

export interface ChatConversation {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
}

interface ChatHistoryStore {
  conversations: ChatConversation[];
}

function getHistoryPath(vaultPath: string): string {
  return path.join(vaultPath, ".obsitui-index", "chats.json");
}

function ensureDir(filePath: string): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

/**
 * Load all chat conversations from disk.
 */
export function loadChatHistory(vaultPath: string): ChatConversation[] {
  const historyPath = getHistoryPath(vaultPath);
  if (!fs.existsSync(historyPath)) {
    return [];
  }

  try {
    const raw = fs.readFileSync(historyPath, "utf-8");
    const store: ChatHistoryStore = JSON.parse(raw);
    return store.conversations ?? [];
  } catch {
    return [];
  }
}

/**
 * Save all conversations to disk.
 */
function saveHistory(vaultPath: string, conversations: ChatConversation[]): void {
  const historyPath = getHistoryPath(vaultPath);
  ensureDir(historyPath);
  const store: ChatHistoryStore = { conversations };
  fs.writeFileSync(historyPath, JSON.stringify(store, null, 2), "utf-8");
}

/**
 * Generate a conversation title from the first user message.
 */
function generateTitle(messages: ChatMessage[]): string {
  const firstUser = messages.find((m) => m.role === "user");
  if (!firstUser) return "Untitled";
  const text = firstUser.content.slice(0, 60);
  return text.length < firstUser.content.length ? `${text}...` : text;
}

/**
 * Generate a unique conversation ID.
 */
function generateId(): string {
  return `chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Save or update a conversation.
 * If conversationId is null, creates a new conversation and returns its ID.
 * If conversationId exists, updates that conversation.
 */
export function saveConversation(
  vaultPath: string,
  messages: ChatMessage[],
  conversationId: string | null,
): string {
  const conversations = loadChatHistory(vaultPath);
  const now = new Date().toISOString();

  if (conversationId) {
    // Update existing
    const idx = conversations.findIndex((c) => c.id === conversationId);
    if (idx !== -1) {
      conversations[idx]!.messages = messages;
      conversations[idx]!.updatedAt = now;
      conversations[idx]!.title = generateTitle(messages);
      saveHistory(vaultPath, conversations);
      return conversationId;
    }
  }

  // Create new
  const id = generateId();
  const conversation: ChatConversation = {
    id,
    title: generateTitle(messages),
    messages,
    createdAt: now,
    updatedAt: now,
  };

  // Add at the beginning (most recent first)
  conversations.unshift(conversation);

  // Keep max 50 conversations
  if (conversations.length > 50) {
    conversations.length = 50;
  }

  saveHistory(vaultPath, conversations);
  return id;
}

/**
 * Load a specific conversation by ID.
 */
export function loadConversation(
  vaultPath: string,
  conversationId: string,
): ChatConversation | null {
  const conversations = loadChatHistory(vaultPath);
  return conversations.find((c) => c.id === conversationId) ?? null;
}

/**
 * Delete a conversation by ID.
 */
export function deleteConversation(
  vaultPath: string,
  conversationId: string,
): void {
  const conversations = loadChatHistory(vaultPath);
  const filtered = conversations.filter((c) => c.id !== conversationId);
  saveHistory(vaultPath, filtered);
}
