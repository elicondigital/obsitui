import type { VaultNote } from "./vault.js";

export interface RankedNote {
  note: VaultNote;
  score: number;
  /** The most relevant lines, in note order (line numbers are within the file) */
  snippets: Array<{ line: number; text: string }>;
}

const words = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * Rank loaded notes against a natural-language query: rare words count for
 * more, repeats count for less, and name and tag matches get a boost.
 */
export function rankNotes(notes: VaultNote[], query: string, limit = 10): RankedNote[] {
  const terms = [...new Set(words(query))];
  if (terms.length === 0) return [];

  const docs = notes.map((note) => {
    const content = (note.content ?? "").toLowerCase();
    const heading = `${note.relativePath} ${(note.tags ?? []).join(" ")}`.toLowerCase();
    return { note, content, heading, counts: terms.map((t) => content.split(t).length - 1) };
  });
  const weight = terms.map((term, t) => {
    const matching = docs.filter((d) => d.counts[t]! > 0 || d.heading.includes(term)).length;
    return Math.log(1 + (notes.length - matching + 0.5) / (matching + 0.5));
  });
  const averageLength = docs.reduce((sum, d) => sum + d.content.length, 0) / (docs.length || 1) || 1;

  return docs
    .map(({ note, content, heading, counts }) => {
      const lengthPenalty = 1.2 * (0.25 + (0.75 * content.length) / averageLength);
      const score = terms.reduce((sum, term, t) => {
        const count = counts[t]!;
        const body = (count * 2.2) / (count + lengthPenalty);
        return sum + weight[t]! * (body + (heading.includes(term) ? 2 : 0));
      }, 0);
      return { note, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((r) => ({ ...r, snippets: findSnippets(r.note, terms) }));
}

function findSnippets(note: VaultNote, terms: string[]): RankedNote["snippets"] {
  return (note.content ?? "")
    .split("\n")
    .map((text, i) => {
      const lower = text.toLowerCase();
      return {
        line: (note.bodyLine ?? 0) + i + 1,
        text: text.trim().slice(0, 200),
        hits: terms.filter((t) => lower.includes(t)).length,
      };
    })
    .filter((l) => l.hits > 0)
    .sort((a, b) => b.hits - a.hits || a.line - b.line)
    .slice(0, 3)
    .sort((a, b) => a.line - b.line)
    .map(({ line, text }) => ({ line, text }));
}
