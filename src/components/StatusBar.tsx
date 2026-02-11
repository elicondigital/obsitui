import React from "react";
import { Box, Text } from "ink";
import type { Mode } from "../types.js";

interface StatusBarProps {
  mode: Mode;
  notePath?: string;
  canGoBack?: boolean;
  canGoForward?: boolean;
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
};

const MODE_COLORS: Record<Mode, string> = {
  browse: "cyan",
  view: "green",
  search: "yellow",
  backlinks: "magenta",
  tags: "yellow",
  graph: "green",
  "link-select": "blue",
  command: "magenta",
  input: "cyan",
  confirm: "red",
};

const MODE_HINTS: Record<Mode, string> = {
  browse:       "j/k:nav Enter:open /:search t:tags d:daily n:new p:preview Ctrl+K:cmd q:quit",
  view:         "j/k:scroll h:back Tab:links b:backlinks e:edit /:search Ctrl+O/I:history q:quit",
  search:       "Type to search j/k:select Enter:open Ctrl+S:name/content Esc:cancel",
  backlinks:    "j/k:nav Enter:open Esc:back",
  tags:         "j/k:nav Enter/l:select h:back Esc:close",
  graph:        "j/k:select node Enter:open f:focus Esc:close",
  "link-select":"j/k:select Enter:follow Esc:cancel",
  command:      "Type to filter j/k:select Enter:run Esc:cancel",
  input:        "Type name Enter:confirm Esc:cancel",
  confirm:      "y:yes n:no Esc:cancel",
};

export function StatusBar({ mode, notePath, canGoBack, canGoForward }: StatusBarProps) {
  return (
    <Box justifyContent="space-between">
      <Box gap={2}>
        <Text bold inverse color={MODE_COLORS[mode]}>
          {` ${MODE_LABELS[mode]} `}
        </Text>
        {notePath && <Text dimColor>{notePath}</Text>}
        {(canGoBack || canGoForward) && (
          <Text dimColor>
            [{canGoBack ? "<" : " "}{canGoForward ? ">" : " "}]
          </Text>
        )}
      </Box>
      <Box gap={1}>
        <Text dimColor>
          {MODE_HINTS[mode]}
        </Text>
      </Box>
    </Box>
  );
}
