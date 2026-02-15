#!/usr/bin/env node
import React from "react";
import { render, type Instance } from "ink";
import { App, type AppState } from "./App.js";
import { openInEditorSync } from "./lib/fileops.js";

const args = process.argv.slice(2);

// Simple arg parsing
let vaultPath = ".";
for (let i = 0; i < args.length; i++) {
  const arg = args[i]!;
  if (arg === "--help" || arg === "-h") {
    console.log(`
obsitui - Terminal UI for Obsidian vaults

Usage: obsitui [vault-path]

Arguments:
  vault-path    Path to your Obsidian vault (default: current directory)

Navigation:
  j/k or arrows  Navigate files / scroll note
  Enter / l       Open note or expand folder
  h               Go back / collapse folder / go to parent
  g / G           Go to top / bottom
  PgUp / PgDn     Page up / down

Search & Discovery:
  / or Ctrl+P     Fuzzy finder (quick open)
  Ctrl+S          Toggle name/content search (in search mode)
  t               Browse tags
  b               Show backlinks (in view mode)
  Tab             Follow [[wiki-link]] (in view mode)
  Ctrl+G          Graph view

Navigation History:
  Ctrl+O          Go back in history
  Ctrl+I          Go forward in history

File Operations:
  n               Create new note
  e               Edit in $EDITOR (in view mode)
  R               Rename note (in view mode)
  D               Delete note (in view mode)

Daily Notes:
  d               Open/create today's daily note
  [ / ]           Previous/next daily note

Bookmarks:
  m               Open bookmarks panel (in browse mode)
  B               Toggle bookmark (in view mode)

Other:
  Ctrl+K          Command palette
  Ctrl+R          Refresh vault
  p               Toggle preview panel
  Esc             Cancel / go back
  q               Quit

Notes:
  - Vault auto-refreshes when files change on disk
  - Templates are auto-detected from Obsidian config or Templates/ folder
  - Bookmarks are stored in .obsitui.json in the vault root
`);
    process.exit(0);
  }

  if (!arg.startsWith("-")) {
    vaultPath = arg;
  }
}

// ─── App lifecycle with editor support ───

let ink: Instance | null = null;
let savedState: AppState = {};

function handleStateChange(state: AppState) {
  savedState = state;
}

function handleEditFile(filePath: string) {
  // 1. Unmount Ink (releases raw mode, stdin, stdout)
  if (ink) {
    ink.unmount();
    ink.cleanup();
    ink = null;
  }

  // 2. Clear screen for the editor
  process.stdout.write("\x1B[2J\x1B[H");

  // 3. Run editor synchronously — gets full terminal control
  openInEditorSync(filePath);

  // 4. Re-render Ink with preserved state
  startApp();
}

function startApp() {
  try {
    ink = render(
      <App
        vaultPath={vaultPath}
        onEditFile={handleEditFile}
        initialState={savedState}
        onStateChange={handleStateChange}
      />,
      { exitOnCtrlC: true },
    );
  } catch (err) {
    console.error(`Error: ${(err as Error).message}`);
    process.exit(1);
  }
}

startApp();
