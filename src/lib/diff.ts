/** Line diffs for reviewing proposed note changes. */

export interface DiffLine {
  kind: "add" | "del" | "same";
  text: string;
}

export type DiffRow = DiffLine | { kind: "gap"; text: string };

/** Above this many table cells, show a plain replacement instead of aligning. */
const MAX_CELLS = 4_000_000;

export function diffLines(before: string, after: string): DiffLine[] {
  const a = before === "" ? [] : before.split("\n");
  const b = after === "" ? [] : after.split("\n");

  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }

  const line = (kind: DiffLine["kind"]) => (text: string): DiffLine => ({ kind, text });
  return [
    ...a.slice(0, start).map(line("same")),
    ...alignMiddle(a.slice(start, endA), b.slice(start, endB)),
    ...a.slice(endA).map(line("same")),
  ];
}

/** Longest-common-subsequence alignment. */
function alignMiddle(a: string[], b: string[]): DiffLine[] {
  const replaced = (): DiffLine[] => [
    ...a.map((text): DiffLine => ({ kind: "del", text })),
    ...b.map((text): DiffLine => ({ kind: "add", text })),
  ];
  if (a.length === 0 || b.length === 0 || a.length * b.length > MAX_CELLS) return replaced();

  const width = b.length + 1;
  const lcs = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i * width + j] =
        a[i] === b[j]
          ? lcs[(i + 1) * width + j + 1]! + 1
          : Math.max(lcs[(i + 1) * width + j]!, lcs[i * width + j + 1]!);
    }
  }

  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ kind: "same", text: a[i]! });
      i++;
      j++;
    } else if (lcs[(i + 1) * width + j]! >= lcs[i * width + j + 1]!) {
      out.push({ kind: "del", text: a[i++]! });
    } else {
      out.push({ kind: "add", text: b[j++]! });
    }
  }
  while (i < a.length) out.push({ kind: "del", text: a[i++]! });
  while (j < b.length) out.push({ kind: "add", text: b[j++]! });
  return out;
}

export function diffStat(before: string, after: string): { added: number; removed: number } {
  let added = 0;
  let removed = 0;
  for (const { kind } of diffLines(before, after)) {
    if (kind === "add") added++;
    else if (kind === "del") removed++;
  }
  return { added, removed };
}

/** Replace long unchanged runs with a "gap" row, keeping `context` lines around changes. */
export function foldContext(lines: DiffLine[], context = 3): DiffRow[] {
  const keep = new Uint8Array(lines.length);
  lines.forEach((line, i) => {
    if (line.kind === "same") return;
    keep.fill(1, Math.max(0, i - context), Math.min(lines.length, i + context + 1));
  });

  const rows: DiffRow[] = [];
  for (let i = 0; i < lines.length; ) {
    if (keep[i]) {
      rows.push(lines[i++]!);
      continue;
    }
    const from = i;
    while (i < lines.length && !keep[i]) i++;
    const count = i - from;
    rows.push({ kind: "gap", text: `${count} unchanged line${count === 1 ? "" : "s"}` });
  }
  return rows;
}
