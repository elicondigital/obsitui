import React, { useMemo } from "react";
import * as path from "node:path";
import { Box, Text } from "ink";
import type { Change } from "../lib/ai/changeset.js";
import { diffLines, diffStat, foldContext } from "../lib/diff.js";
import { printable, wrapCells } from "../lib/text.js";
import {
  ACCENT, ACCENT_TERTIARY, COLOR_ERROR, COLOR_SUCCESS, COLOR_WARNING,
  ICON_AI, ICON_SELECTED, SEPARATOR_THIN, TEXT_DIM, TEXT_MUTED, repeat,
} from "../theme.js";

interface ChangesPanelProps {
  changes: Change[];
  /** Paths the user has unticked */
  excluded: ReadonlySet<string>;
  selectedIndex: number;
  scrollOffset: number;
  width: number;
  height: number;
}

type ReviewRow = { kind: "add" | "del" | "same" | "gap" | "note"; sign: string; text: string };

const ROW_COLORS: Record<ReviewRow["kind"], string | undefined> = {
  add: COLOR_SUCCESS,
  del: COLOR_ERROR,
  same: undefined,
  gap: TEXT_DIM,
  note: COLOR_WARNING,
};

/** Every row of a change's diff, wrapped so nothing is hidden off-screen. */
export function reviewRows(change: Change, width: number): ReviewRow[] {
  const rows: ReviewRow[] = [];
  const push = (kind: ReviewRow["kind"], sign: string, text: string) => {
    wrapCells(printable(text), width - 2).forEach((part, i) => rows.push({ kind, sign: i === 0 ? sign : " ", text: part }));
  };
  if (change.from) push("note", "→", `Moved from ${change.from}`);
  if (change.after === null) push("note", "!", "This note will be moved to .trash");
  if (change.from && change.before === change.after) return rows;

  for (const row of foldContext(diffLines(change.before ?? "", change.after ?? ""))) {
    if (row.kind === "gap") push("gap", "⋯", row.text);
    else push(row.kind, { add: "+", del: "−", same: " " }[row.kind], row.text);
  }
  return rows;
}

/** Rows available for the diff, shared with the key handler so it can scroll by page. */
export const reviewPageSize = (height: number): number => Math.max(1, height - 6);

const reviewListWidth = (width: number): number => Math.max(22, Math.min(44, Math.floor(width * 0.34)));
export const reviewDiffWidth = (width: number): number => Math.max(10, width - reviewListWidth(width) - 5);

function changeKind(change: Change): { label: string; color: string } {
  if (change.after === null) return { label: "delete", color: COLOR_ERROR };
  if (change.before === null) return { label: "new", color: COLOR_SUCCESS };
  if (change.from) return { label: "move", color: ACCENT_TERTIARY };
  return { label: "edit", color: COLOR_WARNING };
}

export function ChangesPanel({ changes, excluded, selectedIndex, scrollOffset, width, height }: ChangesPanelProps) {
  const listWidth = reviewListWidth(width);
  const diffWidth = reviewDiffWidth(width);
  const page = reviewPageSize(height);
  const selected = changes[selectedIndex];
  const rows = useMemo(() => (selected ? reviewRows(selected, diffWidth) : []), [selected, diffWidth]);
  const stat = useMemo(
    () => (selected ? diffStat(selected.before ?? "", selected.after ?? "") : { added: 0, removed: 0 }),
    [selected],
  );

  const offset = Math.min(scrollOffset, Math.max(0, rows.length - page));
  const listOffset = Math.max(0, selectedIndex - page + 1);
  const ticked = changes.filter((c) => !excluded.has(c.path)).length;
  const below = rows.length - offset - page;

  return (
    <Box flexDirection="column" width={width} height={height}>
      <Box paddingX={2} height={1} justifyContent="space-between">
        <Text bold><Text color="#818cf8">{ICON_AI} </Text>Review proposed changes</Text>
        <Text color={TEXT_MUTED}>{ticked} of {changes.length} ticked</Text>
      </Box>
      <Box paddingX={2} height={1}>
        <Text color={TEXT_DIM}>{repeat(SEPARATOR_THIN, width - 4)}</Text>
      </Box>

      {selected ? (
        <Box flexDirection="row" height={page + 2} paddingLeft={2}>
          <Box flexDirection="column" width={listWidth}>
            {changes.slice(listOffset, listOffset + page).map((change, i) => {
              const index = listOffset + i;
              const { label, color } = changeKind(change);
              const active = index === selectedIndex;
              return (
                <Text key={change.path} wrap="truncate" bold={active} color={active ? ACCENT : undefined}>
                  {active ? ICON_SELECTED : " "}
                  {excluded.has(change.path) ? "[ ] " : "[x] "}
                  <Text color={color}>{label.padEnd(7)}</Text>
                  {printable(path.basename(change.path, ".md"))}
                </Text>
              );
            })}
          </Box>
          <Box flexDirection="column" width={diffWidth} marginLeft={2}>
            <Text bold wrap="truncate-start">
              {printable(selected.path)}
              <Text color={COLOR_SUCCESS}> +{stat.added}</Text>
              <Text color={COLOR_ERROR}> −{stat.removed}</Text>
            </Text>
            {rows.slice(offset, offset + page).map((row, i) => (
              <Text key={offset + i} color={ROW_COLORS[row.kind]} wrap="truncate">
                {row.sign} {row.text}
              </Text>
            ))}
            {below > 0 && <Text color={COLOR_WARNING}>↓ {below} more line{below === 1 ? "" : "s"}</Text>}
          </Box>
        </Box>
      ) : (
        <Box flexDirection="column" paddingX={2} height={page + 2}>
          <Text color={TEXT_MUTED}>Nothing to review.</Text>
          <Text color={TEXT_MUTED}>Ask for a change in chat (Ctrl+Y) and it will appear here first.</Text>
        </Box>
      )}

      <Box paddingX={2} height={1}>
        <Text color={TEXT_DIM} wrap="truncate">
          a:apply ticked  Space:tick  x:discard  X:discard all  J/K:scroll  u:undo last apply  Esc:chat
        </Text>
      </Box>
    </Box>
  );
}
