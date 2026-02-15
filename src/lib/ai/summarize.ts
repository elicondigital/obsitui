/**
 * Note summarization using AI.
 *
 * Caches summaries in .obsitui-index/summaries.json to avoid
 * re-summarizing unchanged notes.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import * as crypto from "node:crypto";
import type { AIProviderConfig, StreamCallback } from "./provider.js";
import { chat, chatStream } from "./provider.js";

const INDEX_DIR = ".obsitui-index";
const CACHE_FILE = "summaries.json";

interface SummaryCache {
  [notePath: string]: {
    hash: string;
    summary: string;
  };
}

const SYSTEM_PROMPT = `You are a concise note summarizer. Summarize the given note in 2-4 sentences. Focus on the key points, decisions, and action items. Do not add information that isn't in the note. Use plain language.`;

// ─── Cache ───

function cachePath(vaultPath: string): string {
  return path.join(vaultPath, INDEX_DIR, CACHE_FILE);
}

function loadCache(vaultPath: string): SummaryCache {
  try {
    const p = cachePath(vaultPath);
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, "utf-8"));
    }
  } catch {
    // Ignore
  }
  return {};
}

function saveCache(vaultPath: string, cache: SummaryCache): void {
  const dir = path.join(vaultPath, INDEX_DIR);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(cachePath(vaultPath), JSON.stringify(cache, null, 2), "utf-8");
}

function contentHash(content: string): string {
  return crypto.createHash("md5").update(content).digest("hex");
}

// ─── Public API ───

/**
 * Get a cached summary for a note, or null if not cached / stale.
 */
export function getCachedSummary(
  vaultPath: string,
  notePath: string,
  noteContent: string,
): string | null {
  const cache = loadCache(vaultPath);
  const entry = cache[notePath];
  if (entry && entry.hash === contentHash(noteContent)) {
    return entry.summary;
  }
  return null;
}

/**
 * Summarize a note. Returns cached summary if available.
 */
export async function summarizeNote(
  vaultPath: string,
  config: AIProviderConfig,
  notePath: string,
  noteName: string,
  noteContent: string,
): Promise<string> {
  // Check cache
  const cached = getCachedSummary(vaultPath, notePath, noteContent);
  if (cached) return cached;

  // Generate summary
  const truncated = noteContent.slice(0, 6000);
  const response = await chat(
    config,
    [{ role: "user", content: `Summarize this note titled "${noteName}":\n\n${truncated}` }],
    SYSTEM_PROMPT,
  );

  // Cache it
  const cache = loadCache(vaultPath);
  cache[notePath] = {
    hash: contentHash(noteContent),
    summary: response.content,
  };
  saveCache(vaultPath, cache);

  return response.content;
}

/**
 * Stream a note summary.
 */
export async function summarizeNoteStream(
  vaultPath: string,
  config: AIProviderConfig,
  notePath: string,
  noteName: string,
  noteContent: string,
  onChunk: StreamCallback,
): Promise<string> {
  // Check cache
  const cached = getCachedSummary(vaultPath, notePath, noteContent);
  if (cached) {
    onChunk(cached, true);
    return cached;
  }

  const truncated = noteContent.slice(0, 6000);
  const full = await chatStream(
    config,
    [{ role: "user", content: `Summarize this note titled "${noteName}":\n\n${truncated}` }],
    onChunk,
    SYSTEM_PROMPT,
  );

  // Cache
  const cache = loadCache(vaultPath);
  cache[notePath] = {
    hash: contentHash(noteContent),
    summary: full,
  };
  saveCache(vaultPath, cache);

  return full;
}
