/**
 * Note embedding and vector similarity search.
 *
 * Stores embeddings in .obsitui-index/ within the vault.
 * Uses a simple flat file format — no external vector DB needed.
 *
 * Index format: JSON with { version, model, entries: [{ path, hash, vector }] }
 */

import * as fs from "node:fs";
import * as path from "node:path";
import * as crypto from "node:crypto";
import type { AIProviderConfig } from "./provider.js";
import { embed, embeddingDimension } from "./provider.js";
import type { VaultNote } from "../vault.js";

const INDEX_DIR = ".obsitui-index";
const INDEX_FILE = "embeddings.json";
const INDEX_VERSION = 1;

// ─── Types ───

interface EmbeddingEntry {
  /** Note relative path */
  path: string;
  /** Content hash (to detect changes) */
  hash: string;
  /** Embedding vector */
  vector: number[];
}

interface EmbeddingIndex {
  version: number;
  model: string;
  dimension: number;
  entries: EmbeddingEntry[];
}

export interface SimilarNote {
  note: VaultNote;
  score: number;
}

// ─── Index Management ───

function indexPath(vaultPath: string): string {
  return path.join(vaultPath, INDEX_DIR, INDEX_FILE);
}

function contentHash(content: string): string {
  return crypto.createHash("md5").update(content).digest("hex");
}

function loadIndex(vaultPath: string): EmbeddingIndex | null {
  const p = indexPath(vaultPath);
  try {
    if (fs.existsSync(p)) {
      const data = JSON.parse(fs.readFileSync(p, "utf-8"));
      if (data.version === INDEX_VERSION) return data;
    }
  } catch {
    // Corrupt index — will rebuild
  }
  return null;
}

function saveIndex(vaultPath: string, index: EmbeddingIndex): void {
  const dir = path.join(vaultPath, INDEX_DIR);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(indexPath(vaultPath), JSON.stringify(index), "utf-8");
}

// ─── Prepare text for embedding ───

function prepareNoteText(note: VaultNote): string {
  // Include name + tags + content for richer embeddings
  const parts: string[] = [];
  parts.push(note.name);
  if (note.tags?.length) {
    parts.push(note.tags.join(" "));
  }
  if (note.content) {
    // Strip frontmatter (already stripped by loadNote, but just in case)
    // Truncate to ~8000 chars to stay within embedding model limits
    parts.push(note.content.slice(0, 8000));
  }
  return parts.join("\n\n");
}

// ─── Public API ───

/**
 * Build or update the embedding index.
 * Only embeds notes that are new or changed since last index.
 *
 * @param onProgress Called with (completed, total) during indexing
 */
export async function buildEmbeddingIndex(
  vaultPath: string,
  config: AIProviderConfig,
  notes: VaultNote[],
  onProgress?: (done: number, total: number) => void,
): Promise<number> {
  const model = config.embeddingProvider === "openai"
    ? (config.openaiEmbeddingModel ?? "text-embedding-3-small")
    : (config.ollamaEmbeddingModel ?? "nomic-embed-text");

  const dim = embeddingDimension(config);
  const existing = loadIndex(vaultPath);

  // Build lookup of existing entries by path
  const existingMap = new Map<string, EmbeddingEntry>();
  if (existing && existing.model === model && existing.dimension === dim) {
    for (const entry of existing.entries) {
      existingMap.set(entry.path, entry);
    }
  }

  // Determine which notes need (re)embedding
  const toEmbed: { note: VaultNote; text: string }[] = [];
  const keptEntries: EmbeddingEntry[] = [];

  for (const note of notes) {
    if (!note.content) continue;
    const hash = contentHash(note.content);
    const existingEntry = existingMap.get(note.relativePath);

    if (existingEntry && existingEntry.hash === hash) {
      // Content unchanged — reuse existing embedding
      keptEntries.push(existingEntry);
    } else {
      toEmbed.push({ note, text: prepareNoteText(note) });
    }
  }

  if (toEmbed.length === 0) {
    // Nothing to embed — save cleaned index (removes deleted notes)
    saveIndex(vaultPath, { version: INDEX_VERSION, model, dimension: dim, entries: keptEntries });
    return 0;
  }

  // Embed in batches
  const batchSize = config.embeddingProvider === "openai" ? 50 : 5;
  let completed = 0;

  for (let i = 0; i < toEmbed.length; i += batchSize) {
    const batch = toEmbed.slice(i, i + batchSize);
    const texts = batch.map((b) => b.text);
    const vectors = await embed(config, texts);

    for (let j = 0; j < batch.length; j++) {
      const item = batch[j]!;
      keptEntries.push({
        path: item.note.relativePath,
        hash: contentHash(item.note.content ?? ""),
        vector: vectors[j]!,
      });
    }

    completed += batch.length;
    onProgress?.(completed, toEmbed.length);
  }

  saveIndex(vaultPath, { version: INDEX_VERSION, model, dimension: dim, entries: keptEntries });
  return toEmbed.length;
}

/**
 * Search for notes similar to a query string.
 * Embeds the query, then ranks all indexed notes by cosine similarity.
 */
export async function semanticSearch(
  vaultPath: string,
  config: AIProviderConfig,
  query: string,
  allNotes: VaultNote[],
  maxResults = 20,
): Promise<SimilarNote[]> {
  const index = loadIndex(vaultPath);
  if (!index || index.entries.length === 0) return [];

  // Embed the query
  const [queryVector] = await embed(config, [query]);
  if (!queryVector) return [];

  // Build note lookup
  const noteMap = new Map<string, VaultNote>();
  for (const note of allNotes) {
    noteMap.set(note.relativePath, note);
  }

  // Score all entries
  const scored: SimilarNote[] = [];
  for (const entry of index.entries) {
    const note = noteMap.get(entry.path);
    if (!note) continue;
    const score = cosineSimilarity(queryVector, entry.vector);
    scored.push({ note, score });
  }

  // Sort by score descending
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, maxResults);
}

/**
 * Find notes similar to a given note.
 */
export function findSimilarNotes(
  vaultPath: string,
  notePath: string,
  allNotes: VaultNote[],
  maxResults = 10,
): SimilarNote[] {
  const index = loadIndex(vaultPath);
  if (!index || index.entries.length === 0) return [];

  // Find the target note's vector
  const targetEntry = index.entries.find((e) => e.path === notePath);
  if (!targetEntry) return [];

  const noteMap = new Map<string, VaultNote>();
  for (const note of allNotes) {
    noteMap.set(note.relativePath, note);
  }

  const scored: SimilarNote[] = [];
  for (const entry of index.entries) {
    if (entry.path === notePath) continue; // skip self
    const note = noteMap.get(entry.path);
    if (!note) continue;
    const score = cosineSimilarity(targetEntry.vector, entry.vector);
    scored.push({ note, score });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, maxResults);
}

/**
 * Check if the embedding index exists and is non-empty.
 */
export function hasEmbeddingIndex(vaultPath: string): boolean {
  const index = loadIndex(vaultPath);
  return index !== null && index.entries.length > 0;
}

// ─── Vector Math ───

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i]! * b[i]!;
    normA += a[i]! * a[i]!;
    normB += b[i]! * b[i]!;
  }

  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dotProduct / denom;
}
