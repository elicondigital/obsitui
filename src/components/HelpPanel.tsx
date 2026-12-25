import React from "react";
import { Box, Text } from "ink";
import { ACCENT, ACCENT_SECONDARY, ACCENT_TERTIARY, TEXT_MUTED, TEXT_DIM, SEPARATOR_THIN, repeat } from "../theme.js";

interface HelpPanelProps {
  width: number;
  height: number;
  scrollOffset: number;
}

interface ShortcutEntry {
  key: string;
  description: string;
}

interface ShortcutGroup {
  title: string;
  icon: string;
  color: string;
  shortcuts: ShortcutEntry[];
}

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: "Global",
    icon: "\u25C6",
    color: ACCENT,
    shortcuts: [
      { key: "?", description: "Toggle this help screen" },
      { key: "/  Ctrl+P", description: "Quick open (fuzzy search)" },
      { key: "Ctrl+K", description: "Command palette" },
      { key: "Ctrl+G", description: "Graph view" },
      { key: "Ctrl+R", description: "Refresh vault" },
      { key: "Ctrl+O", description: "Go back in history" },
      { key: "Ctrl+I", description: "Go forward in history" },
      { key: "Ctrl+X", description: "Quick capture to Inbox" },
      { key: "Ctrl+B", description: "Kanban board" },
      { key: "q", description: "Quit" },
    ],
  },
  {
    title: "Browse",
    icon: "\u25C7",
    color: ACCENT,
    shortcuts: [
      { key: "j / k", description: "Navigate up / down" },
      { key: "Enter / l", description: "Open note or expand folder" },
      { key: "h", description: "Collapse folder or go to parent" },
      { key: "g / G", description: "Jump to top / bottom" },
      { key: "d", description: "Open today's daily note" },
      { key: "t", description: "Browse tags" },
      { key: "n", description: "Create new note" },
      { key: "m", description: "Open bookmarks" },
      { key: "p", description: "Toggle preview pane" },
    ],
  },
  {
    title: "View",
    icon: "\u25C6",
    color: "#e879f9",
    shortcuts: [
      { key: "j / k", description: "Scroll down / up" },
      { key: "PgDn / PgUp", description: "Page down / up" },
      { key: "g / G", description: "Jump to top / bottom" },
      { key: "h / Esc", description: "Back to browse" },
      { key: "Tab", description: "Follow a [[wiki-link]]" },
      { key: "b", description: "Show backlinks" },
      { key: "t", description: "Browse tags" },
      { key: "B", description: "Toggle bookmark" },
      { key: "i", description: "Inline edit (vim editor)" },
      { key: "e", description: "Edit in $EDITOR" },
      { key: "d", description: "Open today's daily note" },
      { key: "s", description: "AI summarize note" },
      { key: "S", description: "AI tag & link suggestions" },
      { key: "R", description: "Rename note" },
      { key: "D", description: "Delete note" },
      { key: "[ / ]", description: "Previous / next daily note" },
      { key: "/", description: "Search within note (n/N: next/prev match)" },
      { key: "O", description: "Toggle outline / TOC sidebar" },
      { key: "P", description: "Toggle pin note (stays at top of sidebar)" },
    ],
  },
  {
    title: "Search",
    icon: "\u2315",
    color: ACCENT_SECONDARY,
    shortcuts: [
      { key: "type", description: "Filter notes" },
      { key: "j / k", description: "Select result" },
      { key: "Enter", description: "Open selected" },
      { key: "Ctrl+S", description: "Cycle: name / content / semantic" },
      { key: "Esc", description: "Close search" },
    ],
  },
  {
    title: "Panes (Ctrl+W, then)",
    icon: "\u25EB",
    color: ACCENT_TERTIARY,
    shortcuts: [
      { key: "v / s", description: "Split notes side by side / stacked" },
      { key: "w", description: "Go to the next pane" },
      { key: "h/j/k/l", description: "Go to the pane in that direction" },
      { key: "c", description: "Close the focused pane" },
      { key: "o", description: "Keep only the focused pane" },
      { key: "b", description: "Hide or show the sidebar" },
    ],
  },
  {
    title: "AI Features",
    icon: "\u2726",
    color: "#818cf8",
    shortcuts: [
      { key: "Ctrl+Y", description: "Ask your vault, or have it propose changes" },
      { key: "s", description: "Summarize current note (view mode)" },
      { key: "S", description: "AI tag & link suggestions (view mode)" },
      { key: "Ctrl+E", description: "Build / rebuild embedding index" },
      { key: "Ctrl+N", description: "Find similar notes (view mode)" },
    ],
  },
  {
    title: "AI Chat",
    icon: "\u2726",
    color: "#818cf8",
    shortcuts: [
      { key: "type", description: "Send a message" },
      { key: "Ctrl+N", description: "New conversation" },
      { key: "Ctrl+H", description: "Cycle through chat history" },
      { key: "Ctrl+T", description: "Delete current conversation" },
      { key: "Ctrl+U/D", description: "Scroll up / down half page" },
      { key: "Ctrl+E", description: "Snap to bottom" },
      { key: "Tab", description: "Review proposed changes" },
      { key: "Esc", description: "Stop the reply, or close chat" },
    ],
  },
  {
    title: "AI Change Review",
    icon: "\u2726",
    color: "#818cf8",
    shortcuts: [
      { key: "j / k", description: "Select a note" },
      { key: "J / K", description: "Scroll the diff (also Ctrl+D / Ctrl+U)" },
      { key: "Space", description: "Tick or untick a note" },
      { key: "a", description: "Apply the ticked changes" },
      { key: "x / X", description: "Discard this change / all changes" },
      { key: "u", description: "Undo the last applied batch" },
      { key: "Esc", description: "Back to chat" },
    ],
  },
  {
    title: "Graph",
    icon: "\u2B2A",
    color: ACCENT_TERTIARY,
    shortcuts: [
      { key: "j / k", description: "Select next / previous node" },
      { key: "Enter", description: "Open selected note" },
      { key: "f", description: "Focus: local graph for selected node" },
      { key: "l", description: "Toggle local / global graph" },
      { key: "Esc", description: "Close graph" },
    ],
  },
  {
    title: "Kanban",
    icon: "\u25A3",
    color: ACCENT_SECONDARY,
    shortcuts: [
      { key: "h / l", description: "Move between columns" },
      { key: "j / k", description: "Navigate items in column" },
      { key: "Enter", description: "Toggle task status" },
      { key: "o", description: "Open source note" },
      { key: "Esc", description: "Close kanban" },
    ],
  },
  {
    title: "Bookmarks",
    icon: "\u2605",
    color: "#fb923c",
    shortcuts: [
      { key: "j / k", description: "Navigate" },
      { key: "Enter", description: "Open bookmark" },
      { key: "B", description: "Remove bookmark" },
      { key: "J / K", description: "Reorder bookmark down / up" },
      { key: "Esc", description: "Close" },
    ],
  },
  {
    title: "Editor (Vim)",
    icon: "\u270E",
    color: "#34d399",
    shortcuts: [
      { key: "Esc", description: "Return to normal mode / exit editor" },
      { key: "i / a / o / O", description: "Enter insert mode (at/after/below/above)" },
      { key: "v", description: "Enter visual selection mode" },
      { key: "h/j/k/l", description: "Move cursor (left/down/up/right)" },
      { key: "w / b / e", description: "Word forward / back / end" },
      { key: "0 / $ / ^", description: "Line start / end / first non-blank" },
      { key: "gg / G", description: "Document start / end (or line N)" },
      { key: "d + motion", description: "Delete (dd=line, dw, d$, etc.)" },
      { key: "c + motion", description: "Change (cc=line, cw, c$, etc.)" },
      { key: "y + motion", description: "Yank (yy=line, yw, etc.)" },
      { key: "p / P", description: "Paste below / above" },
      { key: "x / X", description: "Delete char at / before cursor" },
      { key: "r<char>", description: "Replace character under cursor" },
      { key: "J", description: "Join current line with next" },
      { key: "u", description: "Undo" },
      { key: "Ctrl+R", description: "Redo" },
      { key: ".", description: "Repeat last command" },
      { key: ":", description: "Command mode (:w :q :wq :q! :<line>)" },
      { key: "f<char>", description: "Find char forward on line" },
      { key: "%", description: "Jump to matching bracket" },
      { key: "Ctrl+S", description: "Save and exit editor" },
    ],
  },
];

export function HelpPanel({ width, height, scrollOffset }: HelpPanelProps) {
  // Build all display lines
  const lines: Array<{ type: "title" | "shortcut" | "blank"; text?: string; key?: string; desc?: string; color?: string; icon?: string }> = [];

  for (const group of SHORTCUT_GROUPS) {
    if (lines.length > 0) lines.push({ type: "blank" });
    lines.push({ type: "title", text: group.title, color: group.color, icon: group.icon });
    for (const s of group.shortcuts) {
      lines.push({ type: "shortcut", key: s.key, desc: s.description, color: group.color });
    }
  }

  const maxVisible = height - 4;
  const maxScroll = Math.max(0, lines.length - maxVisible);
  const clampedOffset = Math.min(scrollOffset, maxScroll);
  const visibleLines = lines.slice(clampedOffset, clampedOffset + maxVisible);

  const keyColWidth = 16;

  return (
    <Box flexDirection="column" width={width} height={height}>
      {/* Header */}
      <Box paddingX={2} height={1} justifyContent="space-between">
        <Box>
          <Text color={ACCENT} bold>{"?"} </Text>
          <Text bold>Keyboard Shortcuts</Text>
        </Box>
        <Text color={TEXT_DIM}>
          {lines.length > maxVisible
            ? `${clampedOffset + 1}-${Math.min(clampedOffset + maxVisible, lines.length)}/${lines.length}`
            : ""}
        </Text>
      </Box>

      {/* Separator */}
      <Box paddingX={2} height={1}>
        <Text color={TEXT_DIM}>{repeat(SEPARATOR_THIN, Math.max(0, width - 4))}</Text>
      </Box>

      {/* Content */}
      <Box flexDirection="column" paddingX={2} flexGrow={1}>
        {visibleLines.map((line, i) => {
          if (line.type === "blank") {
            return <Text key={i}> </Text>;
          }
          if (line.type === "title") {
            return (
              <Text key={i} color={line.color} bold>
                {line.icon} {line.text}
              </Text>
            );
          }
          // shortcut
          const keyStr = (line.key ?? "").padEnd(keyColWidth);
          return (
            <Box key={i}>
              <Text color={line.color} bold>
                {"  "}{keyStr}
              </Text>
              <Text color={TEXT_MUTED}>{line.desc}</Text>
            </Box>
          );
        })}
      </Box>

      {/* Footer */}
      <Box paddingX={2} height={1}>
        <Text color={TEXT_DIM}>
          j/k:scroll  Esc or ?:close
        </Text>
      </Box>
    </Box>
  );
}
