/**
 * Extract heading hierarchy from markdown content for TOC/outline display.
 */

export interface HeadingEntry {
  /** Heading level 1-6 */
  level: number;
  /** Raw heading text (without # prefix) */
  text: string;
  /** 0-based line number in the original content */
  lineNumber: number;
}

/**
 * Parse markdown content and extract all headings with their levels and positions.
 */
export function extractHeadings(content: string): HeadingEntry[] {
  const lines = content.split("\n");
  const headings: HeadingEntry[] = [];
  let inCodeBlock = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;

    // Track code blocks to avoid extracting headings from them
    if (line.startsWith("```")) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock) continue;

    const match = line.match(/^(#{1,6})\s+(.+)$/);
    if (match) {
      headings.push({
        level: match[1]!.length,
        text: match[2]!.replace(/\*\*|__|\*|_|~~|==|`/g, "").trim(), // strip inline formatting
        lineNumber: i,
      });
    }
  }

  return headings;
}
