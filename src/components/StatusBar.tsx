import React from "react";
import { Box, Text } from "ink";
import type { Mode } from "../types.js";
import { ACCENT, TEXT_MUTED, TEXT_DIM, MODE_COLORS, ICON_ARROW_LEFT, ICON_ARROW_RIGHT, SEPARATOR_DOT } from "../theme.js";

interface StatusBarProps {
  mode: Mode;
  notePath?: string;
  canGoBack?: boolean;
  canGoForward?: boolean;
  pomodoroText?: string;
  pomodoroColor?: string;
  /** Replaces the mode's usual key hints */
  hint?: string;
}

const MODE_LABELS: Record<Mode, string> = {
  browse: "BROWSE",
  view: "VIEW",
  search: "SEARCH",
  backlinks: "BACKLINKS",
  tags: "TAGS",
  graph: "GRAPH",
  "link-select": "LINKS",
  command: "COMMAND",
  input: "INPUT",
  confirm: "CONFIRM",
  bookmarks: "BOOKMARKS",
  "template-pick": "TEMPLATE",
  "ai-chat": "AI CHAT",
  "ai-review": "REVIEW",
  "ai-summary": "SUMMARY",
  "ai-suggestions": "AI SUGGEST",
  kanban: "KANBAN",
  edit: "EDIT",
  help: "HELP",
  outline: "OUTLINE",
};

const MODE_ICONS: Record<Mode, string> = {
  browse: "\u25C7",     // ◇
  view: "\u25C6",       // ◆
  search: "\u2315",     // ⌕
  backlinks: "\u21C4",  // ⇄
  tags: "#",
  graph: "\u2B2A",      // ⬪
  "link-select": "\u21C4",
  command: "\u2318",     // ⌘
  input: "\u270E",       // ✎
  confirm: "!",
  bookmarks: "\u2605",   // ★
  "template-pick": "\u25A3", // ▣
  "ai-chat": "\u2726",   // ✦
  "ai-review": "\u2726",
  "ai-summary": "\u2726",
  "ai-suggestions": "\u2726",
  kanban: "\u25A6",         // ▦
  edit: "\u270E",           // ✎
  help: "?",
  outline: "\u2630",        // ☰
};

const MODE_HINTS: Record<Mode, string> = {
  browse:       "j/k  Enter  /search  t:tags  d:daily  n:new  m:marks  ?:help  q",
  view:         "j/k  h:back  Tab:links  b:refs  B:mark  s:AI  e:edit  ?:help  q",
  search:       "type to filter  j/k  Enter  ^S:mode  Esc",
  backlinks:    "j/k  Enter  Esc",
  tags:         "j/k  Enter  h:back  Esc",
  graph:        "j/k  Enter  f:focus  Esc",
  "link-select":"j/k  Enter  Esc",
  command:      "type to filter  j/k  Enter  Esc",
  input:        "type  Enter  Esc",
  confirm:      "y:confirm  n:cancel",
  bookmarks:    "j/k  Enter  B:remove  J/K:reorder  Esc",
  "template-pick": "j/k  Enter  Esc:blank",
  "ai-chat":    "type  Enter:send  Esc",
  "ai-review": "j/k  Space:tick  a:apply  x:discard  Esc",
  "ai-summary": "Esc:close",
  "ai-suggestions": "j/k  a:accept  Esc",
  kanban: "h/l:column  j/k:task  Enter:toggle  o:open  Esc",
  edit: "vim motions  i:insert  v:visual  d/c/y:ops  Esc:save+exit",
  help: "j/k  Esc  ?:toggle",
  outline: "j/k  Enter:jump  g/G:top/bottom  O/Esc:close",
};

export function StatusBar({ mode, notePath, canGoBack, canGoForward, pomodoroText, pomodoroColor, hint }: StatusBarProps) {
  const modeColor = MODE_COLORS[mode] ?? ACCENT;
  const icon = MODE_ICONS[mode] ?? "";

  return (
    <Box height={1}>
      {/* Mode badge */}
      <Text backgroundColor={modeColor} color="#1f2937" bold>
        {` ${icon} ${MODE_LABELS[mode]} `}
      </Text>

      {/* Path breadcrumb */}
      {notePath && (
        <Box>
          <Text color={TEXT_DIM}> {SEPARATOR_DOT} </Text>
          <Text color={TEXT_MUTED}>{notePath}</Text>
        </Box>
      )}

      {/* History arrows */}
      {(canGoBack || canGoForward) && (
        <Box>
          <Text color={TEXT_DIM}> </Text>
          <Text color={canGoBack ? modeColor : TEXT_DIM}>
            {ICON_ARROW_LEFT}
          </Text>
          <Text color={canGoForward ? modeColor : TEXT_DIM}>
            {ICON_ARROW_RIGHT}
          </Text>
        </Box>
      )}

      {/* Pomodoro timer */}
      {pomodoroText && (
        <Box>
          <Text color={TEXT_DIM}> {SEPARATOR_DOT} </Text>
          <Text color={pomodoroColor ?? "#ef4444"} bold>{pomodoroText}</Text>
        </Box>
      )}

      <Box flexGrow={1} />

      {/* Hints */}
      <Text color={TEXT_DIM}>
        {hint ?? MODE_HINTS[mode]}
      </Text>
    </Box>
  );
}
