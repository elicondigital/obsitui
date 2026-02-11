/**
 * fzf-style fuzzy finder with scoring.
 *
 * Scoring rewards:
 *  - Consecutive character matches
 *  - Matches at word boundaries (after /, -, _, space)
 *  - Matches at the start of the string
 *  - Shorter targets rank higher on ties
 *
 * Returns results sorted best-first.
 */

export interface FuzzyResult<T> {
  item: T;
  score: number;
  /** Indices of matched characters in the display string */
  matches: number[];
}

/**
 * Score a single target string against a query.
 * Returns null if no match, otherwise { score, matches }.
 */
export function fuzzyScore(
  query: string,
  target: string,
): { score: number; matches: number[] } | null {
  const q = query.toLowerCase();
  const t = target.toLowerCase();

  if (q.length === 0) return { score: 0, matches: [] };
  if (q.length > t.length) return null;

  // Quick check: does the target contain all query chars in order?
  let qi = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) qi++;
  }
  if (qi < q.length) return null;

  // Now score with best-match heuristic
  const matches: number[] = [];
  let score = 0;
  qi = 0;
  let prevMatchIndex = -2;

  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      matches.push(ti);

      // Consecutive bonus
      if (ti === prevMatchIndex + 1) {
        score += 8;
      }

      // Word boundary bonus
      if (ti === 0) {
        score += 12; // start of string
      } else {
        const prev = t[ti - 1]!;
        if (prev === "/" || prev === "\\" || prev === "-" || prev === "_" || prev === " " || prev === ".") {
          score += 10; // word boundary
        }
      }

      // Exact case match bonus
      if (target[ti] === query[qi]) {
        score += 2;
      }

      // Base match score
      score += 4;

      prevMatchIndex = ti;
      qi++;
    }
  }

  // Penalize longer targets slightly (prefer shorter matches)
  score -= Math.floor(t.length / 10);

  return { score, matches };
}

/**
 * Run fuzzy search over a list of items.
 */
export function fuzzySearch<T>(
  query: string,
  items: T[],
  getSearchText: (item: T) => string,
  maxResults = 50,
): FuzzyResult<T>[] {
  if (!query) return items.slice(0, maxResults).map((item) => ({ item, score: 0, matches: [] }));

  const results: FuzzyResult<T>[] = [];

  for (const item of items) {
    const text = getSearchText(item);
    const result = fuzzyScore(query, text);
    if (result) {
      results.push({ item, ...result });
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results.slice(0, maxResults);
}
