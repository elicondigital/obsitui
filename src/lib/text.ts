/** Text layout for terminal cells. */

const WIDE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Emoji_Presentation}\u3000-\u303F\uFF01-\uFF60]/u;
const COMBINING = /[\p{Mark}\u200D\uFE0F]/u;

export function cellWidth(text: string): number {
  let width = 0;
  for (const ch of text) width += COMBINING.test(ch) ? 0 : WIDE.test(ch) ? 2 : 1;
  return width;
}

/** Split text into rows of at most `width` cells, preferring spaces. Joining the rows gives the text back. */
export function wrapCells(text: string, width: number): string[] {
  const max = Math.max(2, width);
  const rows: string[] = [];
  let row = "";
  let rowWidth = 0;
  for (const word of text.match(/\s+|\S+\s?/g) ?? []) {
    const wordWidth = cellWidth(word);
    if (rowWidth > 0 && rowWidth + wordWidth > max && wordWidth <= max) {
      rows.push(row);
      row = "";
      rowWidth = 0;
    }
    for (const ch of word) {
      const w = cellWidth(ch);
      if (rowWidth + w > max) {
        rows.push(row);
        row = "";
        rowWidth = 0;
      }
      row += ch;
      rowWidth += w;
    }
  }
  if (row || rows.length === 0) rows.push(row);
  return rows;
}

/**
 * Make text safe and honest to display: escape sequences cannot reach the
 * terminal, and invisible or text-reordering characters are shown.
 */
export function printable(text: string): string {
  return text
    .replace(/\t/g, "    ")
    .replace(/[\x00-\x1f]/g, (c) => String.fromCharCode(0x2400 + c.charCodeAt(0)))
    .replace(/[\x7f-\x9f\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, (c) =>
      `<U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}>`,
    );
}
