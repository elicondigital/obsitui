import * as path from "node:path";
import { resolveLink, type VaultNote } from "./vault.js";

const CODE = /(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`)/;
const WIKILINK = /\[\[([^\]|#\n]+)([^\]\n]*)\]\]/g;

const stripExt = (p: string) => p.replace(/\.(md|markdown)$/i, "");

export interface LinkEdit {
  relativePath: string;
  before: string;
  after: string;
}

/**
 * Work out how every [[wiki-link]] to a note must change when it moves.
 * Pure: `readRaw` supplies file text, nothing is written. Links inside code
 * are left alone, as are links that resolve to a different note.
 */
export function planLinkUpdates(
  notes: VaultNote[],
  fromRel: string,
  toRel: string,
  readRaw: (note: VaultNote) => string | null,
): LinkEdit[] {
  const newPath = stripExt(toRel);
  const newName = path.basename(newPath);
  const taken = notes.some(
    (n) => n.relativePath !== fromRel && n.name.toLowerCase() === newName.toLowerCase(),
  );
  const oldName = path.basename(stripExt(fromRel)).toLowerCase();
  const edits: LinkEdit[] = [];

  for (const note of notes) {
    const before = readRaw(note);
    if (before === null || !before.includes("[[")) continue;

    const after = before
      .split(CODE)
      .map((part, i) =>
        i % 2 === 1
          ? part
          : part.replace(WIKILINK, (whole, target: string, rest: string) => {
              const clean = target.trim();
              if (path.basename(stripExt(clean)).toLowerCase() !== oldName) return whole;
              if (resolveLink(notes, clean)?.relativePath !== fromRel) return whole;
              const replacement = clean.includes("/") || taken ? newPath : newName;
              const ext = /\.md$/i.test(clean) ? ".md" : "";
              return `[[${replacement}${ext}${rest}]]`;
            }),
      )
      .join("");

    if (after !== before) edits.push({ relativePath: note.relativePath, before, after });
  }
  return edits;
}
