/**
 * Retrieval-Augmented Generation (RAG) for vault chat.
 *
 * 1. Takes user query
 * 2. Retrieves relevant notes via semantic search
 * 3. Builds a context prompt with retrieved content
 * 4. Sends to LLM for grounded response
 */

import type { AIProviderConfig, ChatMessage, StreamCallback } from "./provider.js";
import { chat, chatStream } from "./provider.js";
import { semanticSearch, hasEmbeddingIndex, type SimilarNote } from "./embeddings.js";
import { isEmbeddingsConfigured } from "./config.js";
import type { VaultNote } from "../vault.js";
import { loadNote } from "../vault.js";

const SYSTEM_PROMPT = `You are an AI assistant helping the user navigate and understand their personal knowledge base (Obsidian vault).

When answering questions:
- Base your answers on the provided note excerpts
- Cite which notes your answer draws from using [[Note Name]] syntax
- If the notes don't contain enough information, say so honestly
- Be concise and direct
- Use the same terminology the user uses in their notes`;

export interface RAGResult {
  /** The AI response */
  response: string;
  /** Notes that were retrieved as context */
  sources: VaultNote[];
}

/**
 * Retrieve relevant notes for a query.
 * Uses semantic search if embedding index exists, otherwise falls back
 * to keyword matching on note names and content.
 */
async function retrieveContext(
  vaultPath: string,
  config: AIProviderConfig,
  query: string,
  allNotes: VaultNote[],
  maxContextNotes: number,
): Promise<VaultNote[]> {
  // Try semantic search first if embeddings are available
  if (isEmbeddingsConfigured(config) && hasEmbeddingIndex(vaultPath)) {
    const similar = await semanticSearch(vaultPath, config, query, allNotes, maxContextNotes);
    if (similar.length > 0) {
      return similar.map((s) => s.note);
    }
  }

  // Fallback: keyword search across note names and content
  const words = query.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  if (words.length === 0) return [];

  const scored: Array<{ note: VaultNote; score: number }> = [];
  for (const note of allNotes) {
    const loaded = note.content ? note : loadNote(note);
    const nameLower = note.name.toLowerCase();
    const contentLower = (loaded.content ?? "").toLowerCase();

    let score = 0;
    for (const word of words) {
      // Name matches are worth more
      if (nameLower.includes(word)) score += 10;
      // Count content occurrences (capped)
      const matches = contentLower.split(word).length - 1;
      score += Math.min(matches, 5);
    }

    if (score > 0) {
      scored.push({ note: loaded, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, maxContextNotes).map((s) => s.note);
}

/**
 * Build the user message with context.
 */
function buildUserMessage(context: string, query: string): string {
  return context
    ? `Here are relevant excerpts from my notes:\n\n${context}\n\nMy question: ${query}`
    : query;
}

/**
 * Chat with the vault using RAG.
 * Retrieves relevant notes and sends them as context to the LLM.
 */
export async function ragChat(
  vaultPath: string,
  config: AIProviderConfig,
  query: string,
  allNotes: VaultNote[],
  conversationHistory: ChatMessage[],
  maxContextNotes = 5,
): Promise<RAGResult> {
  const sources = await retrieveContext(vaultPath, config, query, allNotes, maxContextNotes);
  const context = buildContext(sources);

  const messages: ChatMessage[] = [
    ...conversationHistory,
    { role: "user", content: buildUserMessage(context, query) },
  ];

  const response = await chat(config, messages, SYSTEM_PROMPT);
  return { response: response.content, sources };
}

/**
 * Stream a RAG chat response.
 */
export async function ragChatStream(
  vaultPath: string,
  config: AIProviderConfig,
  query: string,
  allNotes: VaultNote[],
  conversationHistory: ChatMessage[],
  onChunk: StreamCallback,
  maxContextNotes = 5,
): Promise<RAGResult> {
  const sources = await retrieveContext(vaultPath, config, query, allNotes, maxContextNotes);
  const context = buildContext(sources);

  const messages: ChatMessage[] = [
    ...conversationHistory,
    { role: "user", content: buildUserMessage(context, query) },
  ];

  const response = await chatStream(config, messages, onChunk, SYSTEM_PROMPT);
  return { response, sources };
}

function buildContext(notes: VaultNote[]): string {
  const parts: string[] = [];

  for (const note of notes) {
    const loaded = note.content ? note : loadNote(note);
    if (!loaded.content) continue;

    // Truncate individual notes to keep total context reasonable
    const content = loaded.content.slice(0, 3000);
    parts.push(`--- [[${note.name}]] ---\n${content}`);
  }

  return parts.join("\n\n");
}
