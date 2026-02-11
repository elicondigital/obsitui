import React, { useState, useCallback, useMemo, useEffect, useRef } from "react";
import { Box, Text, useApp, useInput } from "ink";
import * as path from "node:path";
import type { Mode } from "./types.js";
import {
  type VaultFolder,
  type VaultNote,
  type VaultEntry,
  isFolder,
  isNote,
  flattenVisible,
  flattenNotes,
  loadNote,
  scanVault,
  resolveLink,
} from "./lib/vault.js";
import { fuzzySearch, type FuzzyResult } from "./lib/fuzzy.js";
import { VaultIndex, type ContentSearchResult } from "./lib/cache.js";
import { getOrCreateDailyNote, getAdjacentDailyNote } from "./lib/daily.js";
import { createNote, renameNote, deleteNote } from "./lib/fileops.js";
import { NavigationHistory } from "./lib/history.js";
import type { BacklinkEntry } from "./lib/backlinks.js";
import type { TagEntry } from "./components/TagBrowser.js";
import type { Command } from "./components/CommandPalette.js";

import { Sidebar } from "./components/Sidebar.js";
import { NoteView } from "./components/NoteView.js";
import { NotePreview } from "./components/NotePreview.js";
import { SearchBar } from "./components/SearchBar.js";
import { StatusBar } from "./components/StatusBar.js";
import { FuzzyFinder } from "./components/FuzzyFinder.js";
import { ContentSearch } from "./components/ContentSearch.js";
import { BacklinksPanel } from "./components/BacklinksPanel.js";
import { TagBrowser } from "./components/TagBrowser.js";
import { GraphView } from "./components/GraphView.js";
import { LinkSelector } from "./components/LinkSelector.js";
import { CommandPalette } from "./components/CommandPalette.js";
import { InputPrompt } from "./components/InputPrompt.js";
import { Toast, type ToastMessage } from "./components/Toast.js";
import { useTerminalSize } from "./hooks/useTerminalSize.js";

// ─── App Props (supports editor unmount/re-render pattern) ───

export interface AppState {
  activeNotePath?: string;
  selectedIndex?: number;
  mode?: Mode;
}

export interface AppProps {
  vaultPath: string;
  onEditFile?: (filePath: string) => void;
  initialState?: AppState;
  onStateChange?: (state: AppState) => void;
}

// ─── Command definitions ───

const COMMANDS: Command[] = [
  { id: "search",       label: "Quick Open",           shortcut: "/",       description: "Fuzzy search notes" },
  { id: "daily",        label: "Open Daily Note",      shortcut: "d",       description: "Open or create today's daily note" },
  { id: "backlinks",    label: "Show Backlinks",       shortcut: "b",       description: "Show backlinks for current note" },
  { id: "tags",         label: "Browse Tags",          shortcut: "t",       description: "Browse notes by tags" },
  { id: "graph",        label: "Graph View",           shortcut: "Ctrl+G",  description: "Show note graph" },
  { id: "new-note",     label: "New Note",             shortcut: "n",       description: "Create a new note" },
  { id: "rename",       label: "Rename Note",          shortcut: "R",       description: "Rename the current note" },
  { id: "delete",       label: "Delete Note",          shortcut: "D",       description: "Delete the current note" },
  { id: "edit",         label: "Edit in $EDITOR",      shortcut: "e",       description: "Open note in external editor" },
  { id: "follow-link",  label: "Follow Link",          shortcut: "Tab",     description: "Select and follow a [[wiki-link]]" },
  { id: "daily-prev",   label: "Previous Daily Note",  shortcut: "[",       description: "Navigate to previous daily note" },
  { id: "daily-next",   label: "Next Daily Note",      shortcut: "]",       description: "Navigate to next daily note" },
  { id: "refresh",      label: "Refresh Vault",        shortcut: "Ctrl+R",  description: "Rescan the vault" },
  { id: "history-back", label: "Go Back",              shortcut: "Ctrl+O",  description: "Go to previous note in history" },
  { id: "history-fwd",  label: "Go Forward",           shortcut: "Ctrl+I",  description: "Go to next note in history" },
];

// ─── Main App ───

export function App({ vaultPath, onEditFile, initialState, onStateChange }: AppProps) {
  const { exit } = useApp();
  const { columns, rows } = useTerminalSize();
  const absVaultPath = path.resolve(vaultPath);

  // ─── Core state ───
  const [vault, setVault] = useState<VaultFolder>(() => scanVault(vaultPath));
  const [selectedIndex, setSelectedIndex] = useState(initialState?.selectedIndex ?? 0);
  const [activeNote, setActiveNote] = useState<VaultNote | null>(() => {
    if (initialState?.activeNotePath) {
      const notes = flattenNotes(scanVault(vaultPath));
      const found = notes.find((n) => n.path === initialState.activeNotePath);
      return found ? loadNote(found) : null;
    }
    return null;
  });
  const [noteScrollOffset, setNoteScrollOffset] = useState(0);
  const [mode, setMode] = useState<Mode>(
    initialState?.mode ?? (initialState?.activeNotePath ? "view" : "browse"),
  );
  const [showPreview, setShowPreview] = useState(true);

  // ─── Vault index (single-pass cache for tags, backlinks, content search) ───
  const vaultIndexRef = useRef<VaultIndex | null>(null);
  const getVaultIndex = useCallback(() => {
    if (!vaultIndexRef.current) {
      vaultIndexRef.current = new VaultIndex(vault);
    }
    return vaultIndexRef.current;
  }, [vault]);

  // Rebuild index when vault changes
  useEffect(() => {
    vaultIndexRef.current = new VaultIndex(vault);
  }, [vault]);

  // ─── Navigation history ───
  const historyRef = useRef(new NavigationHistory());

  // ─── Fuzzy finder state ───
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<FuzzyResult<VaultNote>[]>([]);
  const [searchSelectedIndex, setSearchSelectedIndex] = useState(0);
  const [searchMode, setSearchMode] = useState<"name" | "content">("name");
  const [contentResults, setContentResults] = useState<ContentSearchResult[]>([]);

  // ─── Backlinks state ───
  const [backlinks, setBacklinks] = useState<BacklinkEntry[]>([]);
  const [backlinkSelectedIndex, setBacklinkSelectedIndex] = useState(0);

  // ─── Tag browser state ───
  const [tagView, setTagView] = useState<"tags" | "notes">("tags");
  const [allTags, setAllTags] = useState<TagEntry[]>([]);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [tagSelectedIndex, setTagSelectedIndex] = useState(0);
  const [tagNotes, setTagNotes] = useState<VaultNote[]>([]);
  const [tagNoteSelectedIndex, setTagNoteSelectedIndex] = useState(0);

  // ─── Link selector state ───
  const [linkSelectedIndex, setLinkSelectedIndex] = useState(0);

  // ─── Command palette state ───
  const [commandQuery, setCommandQuery] = useState("");
  const [commandResults, setCommandResults] = useState<FuzzyResult<Command>[]>([]);
  const [commandSelectedIndex, setCommandSelectedIndex] = useState(0);

  // ─── Input prompt state ───
  const [inputLabel, setInputLabel] = useState("");
  const [inputValue, setInputValue] = useState("");
  const [inputAction, setInputAction] = useState<string>("");

  // ─── Confirm dialog state ───
  const [confirmMessage, setConfirmMessage] = useState("");

  // ─── Graph state ───
  const [graphSelectedNode, setGraphSelectedNode] = useState(0);

  // ─── Toast state ───
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastIdRef = useRef(0);

  const addToast = useCallback((text: string, type: ToastMessage["type"] = "info") => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev, { id, text, type }]);
  }, []);
  const removeToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // ─── Layout ───
  const sidebarWidth = Math.max(25, Math.floor(columns * 0.3));
  const contentWidth = columns - sidebarWidth;
  const previewHeight = showPreview ? Math.max(6, Math.floor(rows * 0.25)) : 0;
  const sidebarMainHeight = rows - 3 - previewHeight;
  const mainHeight = rows - 3;

  const visibleEntries = useMemo(() => flattenVisible(vault), [vault]);
  const allNotes = useMemo(() => flattenNotes(vault), [vault]);

  // ─── Preview note (whatever is highlighted in sidebar) ───
  const previewNote = useMemo(() => {
    const item = visibleEntries[selectedIndex];
    if (item && isNote(item.entry)) return item.entry as VaultNote;
    return null;
  }, [visibleEntries, selectedIndex]);

  // ─── State persistence for editor pattern ───
  useEffect(() => {
    onStateChange?.({
      activeNotePath: activeNote?.path,
      selectedIndex,
      mode,
    });
  }, [activeNote, selectedIndex, mode, onStateChange]);

  // ─── Helpers ───
  const refreshVault = useCallback(() => {
    const newVault = scanVault(vaultPath);
    setVault(newVault);
    // Clamp selectedIndex to new vault size
    const newVisible = flattenVisible(newVault);
    setSelectedIndex((prev) => Math.min(prev, Math.max(0, newVisible.length - 1)));
  }, [vaultPath]);

  const toggleFolder = useCallback((folder: VaultFolder) => {
    const toggle = (f: VaultFolder): VaultFolder => ({
      ...f,
      expanded: f.path === folder.path ? !f.expanded : f.expanded,
      children: f.children.map((child) =>
        isFolder(child) ? toggle(child) : child,
      ),
    });
    setVault((v) => toggle(v));
  }, []);

  const openNote = useCallback((note: VaultNote) => {
    const loaded = note.content ? note : loadNote(note);
    setActiveNote(loaded);
    setNoteScrollOffset(0);
    setMode("view");
    historyRef.current.push(loaded);
  }, []);

  const openEntry = useCallback(
    (entry: VaultEntry) => {
      if (isFolder(entry)) {
        toggleFolder(entry);
      } else {
        openNote(entry as VaultNote);
      }
    },
    [toggleFolder, openNote],
  );

  const openFuzzyFinder = useCallback(() => {
    setMode("search");
    setSearchQuery("");
    setSearchMode("name");
    setSearchResults(allNotes.map((item) => ({ item, score: 0, matches: [] })));
    setContentResults([]);
    setSearchSelectedIndex(0);
  }, [allNotes]);

  const openBacklinks = useCallback(() => {
    if (!activeNote) return;
    const idx = getVaultIndex();
    const bl = idx.getBacklinks(activeNote.name);
    setBacklinks(bl);
    setBacklinkSelectedIndex(0);
    setMode("backlinks");
  }, [activeNote, getVaultIndex]);

  const openTagBrowser = useCallback(() => {
    const idx = getVaultIndex();
    setAllTags(idx.getTags());
    setTagView("tags");
    setTagSelectedIndex(0);
    setSelectedTag(null);
    setTagNotes([]);
    setTagNoteSelectedIndex(0);
    setMode("tags");
  }, [getVaultIndex]);

  const selectTag = useCallback((tag: string) => {
    const idx = getVaultIndex();
    setSelectedTag(tag);
    setTagNotes(idx.getNotesForTag(tag));
    setTagNoteSelectedIndex(0);
    setTagView("notes");
  }, [getVaultIndex]);

  const openDailyNote = useCallback(() => {
    try {
      const note = getOrCreateDailyNote(absVaultPath, vault);
      refreshVault();
      openNote(note);
    } catch (err) {
      addToast(`Failed to open daily note: ${(err as Error).message}`, "error");
    }
  }, [absVaultPath, vault, refreshVault, openNote, addToast]);

  const openLinkSelector = useCallback(() => {
    if (!activeNote?.links?.length) {
      addToast("No links in this note", "info");
      return;
    }
    setLinkSelectedIndex(0);
    setMode("link-select");
  }, [activeNote, addToast]);

  const followLink = useCallback(
    (linkTarget: string) => {
      const found = resolveLink(allNotes, linkTarget);
      if (found) {
        openNote(found);
      } else {
        addToast(`Note not found: ${linkTarget}`, "warning");
      }
    },
    [allNotes, openNote, addToast],
  );

  const openCommandPalette = useCallback(() => {
    setMode("command");
    setCommandQuery("");
    setCommandResults(COMMANDS.map((item) => ({ item, score: 0, matches: [] })));
    setCommandSelectedIndex(0);
  }, []);

  const executeCommand = useCallback(
    (cmdId: string) => {
      switch (cmdId) {
        case "search":
          openFuzzyFinder();
          break;
        case "daily":
          openDailyNote();
          break;
        case "backlinks":
          if (activeNote) openBacklinks();
          else addToast("Open a note first", "info");
          break;
        case "tags":
          openTagBrowser();
          break;
        case "graph":
          setGraphSelectedNode(0);
          setMode("graph");
          break;
        case "new-note":
          setInputLabel("New Note Name");
          setInputValue("");
          setInputAction("new-note");
          setMode("input");
          break;
        case "rename":
          if (activeNote) {
            setInputLabel(`Rename "${activeNote.name}"`);
            setInputValue(activeNote.name);
            setInputAction("rename");
            setMode("input");
          } else {
            addToast("Open a note first", "info");
          }
          break;
        case "delete":
          if (activeNote) {
            setConfirmMessage(`Delete "${activeNote.name}"? (y/n)`);
            setMode("confirm");
          } else {
            addToast("Open a note first", "info");
          }
          break;
        case "edit":
          if (activeNote && onEditFile) {
            onEditFile(activeNote.path);
          } else if (!activeNote) {
            addToast("Open a note first", "info");
          } else {
            addToast("Editor not available in this mode", "warning");
          }
          break;
        case "follow-link":
          if (activeNote) openLinkSelector();
          break;
        case "daily-prev":
          if (activeNote) {
            const prev = getAdjacentDailyNote(vault, activeNote.name, "prev");
            if (prev) openNote(prev);
            else addToast("No previous daily note", "info");
          }
          break;
        case "daily-next":
          if (activeNote) {
            const next = getAdjacentDailyNote(vault, activeNote.name, "next");
            if (next) openNote(next);
            else addToast("No next daily note", "info");
          }
          break;
        case "refresh":
          refreshVault();
          addToast("Vault refreshed", "success");
          setMode("browse");
          break;
        case "history-back": {
          const prev = historyRef.current.back();
          if (prev) {
            const loaded = loadNote(prev);
            setActiveNote(loaded);
            setNoteScrollOffset(0);
            setMode("view");
          }
          break;
        }
        case "history-fwd": {
          const next = historyRef.current.forward();
          if (next) {
            const loaded = loadNote(next);
            setActiveNote(loaded);
            setNoteScrollOffset(0);
            setMode("view");
          }
          break;
        }
      }
    },
    [activeNote, vault, onEditFile, openFuzzyFinder, openDailyNote, openBacklinks, openTagBrowser, openLinkSelector, refreshVault, openNote, addToast],
  );

  // ─── Input handler ───
  useInput((input, key) => {
    // ━━━ CONFIRM MODE ━━━
    if (mode === "confirm") {
      if (input === "y" || input === "Y") {
        if (activeNote) {
          try {
            deleteNote(absVaultPath, activeNote.path);
            addToast(`Deleted "${activeNote.name}"`, "success");
            setActiveNote(null);
            refreshVault();
          } catch (err) {
            addToast(`Delete failed: ${(err as Error).message}`, "error");
          }
        }
        setMode("browse");
        return;
      }
      if (input === "n" || input === "N" || key.escape) {
        setMode(activeNote ? "view" : "browse");
        return;
      }
      return;
    }

    // ━━━ INPUT MODE ━━━
    if (mode === "input") {
      if (key.escape) {
        setMode(activeNote ? "view" : "browse");
        return;
      }
      if (key.return) {
        if (!inputValue.trim()) return;
        try {
          if (inputAction === "new-note") {
            const filePath = createNote(absVaultPath, inputValue.trim());
            refreshVault();
            const relPath = path.relative(absVaultPath, filePath);
            openNote({
              path: filePath,
              relativePath: relPath,
              name: path.basename(inputValue.trim(), ".md"),
            });
            addToast(`Created "${inputValue.trim()}"`, "success");
          } else if (inputAction === "rename" && activeNote) {
            const newPath = renameNote(activeNote.path, inputValue.trim());
            refreshVault();
            const relPath = path.relative(absVaultPath, newPath);
            openNote({
              path: newPath,
              relativePath: relPath,
              name: inputValue.trim(),
            });
            addToast(`Renamed to "${inputValue.trim()}"`, "success");
          }
        } catch (err) {
          addToast(`Error: ${(err as Error).message}`, "error");
          setMode(activeNote ? "view" : "browse");
        }
        return;
      }
      if (key.backspace || key.delete) {
        setInputValue((v) => v.slice(0, -1));
        return;
      }
      if (input && !key.ctrl && !key.meta) {
        setInputValue((v) => v + input);
        return;
      }
      return;
    }

    // ━━━ COMMAND PALETTE ━━━
    if (mode === "command") {
      if (key.escape) {
        setMode(activeNote ? "view" : "browse");
        return;
      }
      if (key.return) {
        const cmd = commandResults[commandSelectedIndex];
        if (cmd) executeCommand(cmd.item.id);
        return;
      }
      if (key.downArrow) {
        setCommandSelectedIndex((i) => Math.min(i + 1, commandResults.length - 1));
        return;
      }
      if (key.upArrow) {
        setCommandSelectedIndex((i) => Math.max(i - 1, 0));
        return;
      }
      if (key.backspace || key.delete) {
        const q = commandQuery.slice(0, -1);
        setCommandQuery(q);
        setCommandResults(fuzzySearch(q, COMMANDS, (c) => c.label));
        setCommandSelectedIndex(0);
        return;
      }
      if (input && !key.ctrl && !key.meta) {
        const q = commandQuery + input;
        setCommandQuery(q);
        setCommandResults(fuzzySearch(q, COMMANDS, (c) => c.label));
        setCommandSelectedIndex(0);
        return;
      }
      return;
    }

    // ━━━ FUZZY FINDER ━━━
    if (mode === "search") {
      if (key.escape) {
        setMode(activeNote ? "view" : "browse");
        return;
      }
      if (key.return) {
        if (searchMode === "name") {
          const result = searchResults[searchSelectedIndex];
          if (result) openNote(result.item);
        } else {
          const result = contentResults[searchSelectedIndex];
          if (result) openNote(result.note);
        }
        return;
      }
      // Ctrl+S toggles name/content search
      if (key.ctrl && input === "s") {
        const newMode = searchMode === "name" ? "content" : "name";
        setSearchMode(newMode);
        if (newMode === "content" && searchQuery) {
          const idx = getVaultIndex();
          setContentResults(idx.searchContent(searchQuery));
        } else if (searchQuery) {
          setSearchResults(fuzzySearch(searchQuery, allNotes, (n) => n.name));
        }
        setSearchSelectedIndex(0);
        return;
      }
      if (key.downArrow) {
        const max = searchMode === "name" ? searchResults.length : contentResults.length;
        setSearchSelectedIndex((i) => Math.min(i + 1, max - 1));
        return;
      }
      if (key.upArrow) {
        setSearchSelectedIndex((i) => Math.max(i - 1, 0));
        return;
      }
      if (key.backspace || key.delete) {
        const q = searchQuery.slice(0, -1);
        setSearchQuery(q);
        if (searchMode === "name") {
          setSearchResults(q ? fuzzySearch(q, allNotes, (n) => n.name) : allNotes.map((item) => ({ item, score: 0, matches: [] })));
        } else {
          setContentResults(q ? getVaultIndex().searchContent(q) : []);
        }
        setSearchSelectedIndex(0);
        return;
      }
      if (input && !key.ctrl && !key.meta) {
        const q = searchQuery + input;
        setSearchQuery(q);
        if (searchMode === "name") {
          setSearchResults(fuzzySearch(q, allNotes, (n) => n.name));
        } else {
          setContentResults(getVaultIndex().searchContent(q));
        }
        setSearchSelectedIndex(0);
        return;
      }
      return;
    }

    // ━━━ BACKLINKS MODE ━━━
    if (mode === "backlinks") {
      if (key.escape) {
        setMode("view");
        return;
      }
      if (key.downArrow || input === "j") {
        setBacklinkSelectedIndex((i) => Math.min(i + 1, backlinks.length - 1));
        return;
      }
      if (key.upArrow || input === "k") {
        setBacklinkSelectedIndex((i) => Math.max(i - 1, 0));
        return;
      }
      if (key.return) {
        const bl = backlinks[backlinkSelectedIndex];
        if (bl) openNote(bl.source);
        return;
      }
      return;
    }

    // ━━━ TAG BROWSER MODE ━━━
    if (mode === "tags") {
      if (key.escape) {
        if (tagView === "notes") {
          setTagView("tags");
          return;
        }
        setMode(activeNote ? "view" : "browse");
        return;
      }
      if (tagView === "tags") {
        if (key.downArrow || input === "j") {
          setTagSelectedIndex((i) => Math.min(i + 1, allTags.length - 1));
          return;
        }
        if (key.upArrow || input === "k") {
          setTagSelectedIndex((i) => Math.max(i - 1, 0));
          return;
        }
        if (key.return || input === "l" || key.rightArrow) {
          const tag = allTags[tagSelectedIndex];
          if (tag) selectTag(tag.tag);
          return;
        }
      }
      if (tagView === "notes") {
        if (key.downArrow || input === "j") {
          setTagNoteSelectedIndex((i) => Math.min(i + 1, tagNotes.length - 1));
          return;
        }
        if (key.upArrow || input === "k") {
          setTagNoteSelectedIndex((i) => Math.max(i - 1, 0));
          return;
        }
        if (input === "h" || key.leftArrow) {
          setTagView("tags");
          return;
        }
        if (key.return) {
          const note = tagNotes[tagNoteSelectedIndex];
          if (note) openNote(note);
          return;
        }
      }
      return;
    }

    // ━━━ GRAPH VIEW ━━━
    if (mode === "graph") {
      if (key.escape) {
        setMode(activeNote ? "view" : "browse");
        return;
      }
      if (key.downArrow || input === "j") {
        setGraphSelectedNode((i) => Math.min(i + 1, Math.max(0, allNotes.length - 1)));
        return;
      }
      if (key.upArrow || input === "k") {
        setGraphSelectedNode((i) => Math.max(i - 1, 0));
        return;
      }
      if (key.return) {
        const note = allNotes[graphSelectedNode];
        if (note) openNote(note);
        return;
      }
      if (input === "f") {
        // Toggle focus on selected node — just re-render with new focus
        return;
      }
      return;
    }

    // ━━━ LINK SELECTOR ━━━
    if (mode === "link-select") {
      if (key.escape) {
        setMode("view");
        return;
      }
      if (key.downArrow || input === "j") {
        setLinkSelectedIndex((i) =>
          Math.min(i + 1, (activeNote?.links?.length ?? 1) - 1),
        );
        return;
      }
      if (key.upArrow || input === "k") {
        setLinkSelectedIndex((i) => Math.max(i - 1, 0));
        return;
      }
      if (key.return) {
        const link = activeNote?.links?.[linkSelectedIndex];
        if (link) followLink(link);
        return;
      }
      return;
    }

    // ━━━ GLOBAL SHORTCUTS ━━━
    if (input === "q" && !key.ctrl) {
      exit();
      return;
    }
    if (input === "/" || (key.ctrl && input === "p")) {
      openFuzzyFinder();
      return;
    }
    if (key.ctrl && input === "k") {
      openCommandPalette();
      return;
    }
    if (key.ctrl && input === "g") {
      setGraphSelectedNode(0);
      setMode("graph");
      return;
    }
    if (key.ctrl && input === "r") {
      refreshVault();
      addToast("Vault refreshed", "success");
      return;
    }
    // History: Ctrl+O back, Ctrl+I forward
    if (key.ctrl && input === "o") {
      executeCommand("history-back");
      return;
    }
    if (key.ctrl && input === "i") {
      executeCommand("history-fwd");
      return;
    }

    // ━━━ BROWSE MODE ━━━
    if (mode === "browse") {
      if (input === "j" || key.downArrow) {
        setSelectedIndex((i) => Math.min(i + 1, visibleEntries.length - 1));
        return;
      }
      if (input === "k" || key.upArrow) {
        setSelectedIndex((i) => Math.max(i - 1, 0));
        return;
      }
      if (input === "g") {
        setSelectedIndex(0);
        return;
      }
      if (input === "G") {
        setSelectedIndex(visibleEntries.length - 1);
        return;
      }
      if (key.return || input === "l" || key.rightArrow) {
        const item = visibleEntries[selectedIndex];
        if (item) openEntry(item.entry);
        return;
      }
      if (input === "h" || key.leftArrow) {
        const item = visibleEntries[selectedIndex];
        if (item && isFolder(item.entry) && item.entry.expanded) {
          toggleFolder(item.entry);
        } else if (item) {
          // Navigate to parent folder
          const parentDepth = (item.depth ?? 1) - 1;
          if (parentDepth >= 0) {
            for (let pi = selectedIndex - 1; pi >= 0; pi--) {
              const parent = visibleEntries[pi];
              if (parent && isFolder(parent.entry) && parent.depth === parentDepth) {
                setSelectedIndex(pi);
                break;
              }
            }
          }
        }
        return;
      }
      if (input === "d") {
        openDailyNote();
        return;
      }
      if (input === "t") {
        openTagBrowser();
        return;
      }
      if (input === "n") {
        executeCommand("new-note");
        return;
      }
      if (input === "p") {
        setShowPreview((v) => !v);
        return;
      }
    }

    // ━━━ VIEW MODE ━━━
    if (mode === "view") {
      if (input === "j" || key.downArrow) {
        setNoteScrollOffset((o) => o + 1);
        return;
      }
      if (input === "k" || key.upArrow) {
        setNoteScrollOffset((o) => Math.max(o - 1, 0));
        return;
      }
      if (key.pageDown) {
        setNoteScrollOffset((o) => o + mainHeight - 4);
        return;
      }
      if (key.pageUp) {
        setNoteScrollOffset((o) => Math.max(o - (mainHeight - 4), 0));
        return;
      }
      if (input === "g") {
        setNoteScrollOffset(0);
        return;
      }
      if (input === "G") {
        setNoteScrollOffset(99999); // clamped in NoteView
        return;
      }
      if (input === "h" || key.leftArrow || key.escape) {
        setMode("browse");
        setActiveNote(null);
        return;
      }
      if (key.tab) {
        openLinkSelector();
        return;
      }
      if (input === "b") {
        openBacklinks();
        return;
      }
      if (input === "t") {
        openTagBrowser();
        return;
      }
      if (input === "e") {
        executeCommand("edit");
        return;
      }
      if (input === "R") {
        executeCommand("rename");
        return;
      }
      if (input === "D") {
        executeCommand("delete");
        return;
      }
      if (input === "d") {
        openDailyNote();
        return;
      }
      if (input === "[") {
        executeCommand("daily-prev");
        return;
      }
      if (input === "]") {
        executeCommand("daily-next");
        return;
      }
    }
  });

  // ─── Render ───
  const renderContentPane = () => {
    if (mode === "search") {
      if (searchMode === "content") {
        return (
          <ContentSearch
            query={searchQuery}
            results={contentResults}
            selectedIndex={searchSelectedIndex}
            width={contentWidth}
            height={mainHeight}
          />
        );
      }
      return (
        <FuzzyFinder
          query={searchQuery}
          results={searchResults}
          selectedIndex={searchSelectedIndex}
          width={contentWidth}
          height={mainHeight}
          searchMode={searchMode}
        />
      );
    }
    if (mode === "backlinks") {
      return (
        <BacklinksPanel
          backlinks={backlinks}
          selectedIndex={backlinkSelectedIndex}
          width={contentWidth}
          height={mainHeight}
          noteName={activeNote?.name ?? ""}
        />
      );
    }
    if (mode === "tags") {
      return (
        <TagBrowser
          view={tagView}
          tags={allTags}
          selectedTag={selectedTag}
          tagSelectedIndex={tagSelectedIndex}
          notes={tagNotes}
          noteSelectedIndex={tagNoteSelectedIndex}
          width={contentWidth}
          height={mainHeight}
        />
      );
    }
    if (mode === "graph") {
      return (
        <GraphView
          vault={vault}
          focusNote={activeNote?.name}
          selectedNodeIndex={graphSelectedNode}
          width={contentWidth}
          height={mainHeight}
        />
      );
    }
    return (
      <NoteView
        note={activeNote}
        width={contentWidth}
        height={mainHeight}
        scrollOffset={noteScrollOffset}
      />
    );
  };

  const renderOverlay = () => {
    if (mode === "link-select" && activeNote?.links) {
      return (
        <Box position="absolute" marginLeft={sidebarWidth + 2} marginTop={2}>
          <LinkSelector
            links={activeNote.links}
            selectedIndex={linkSelectedIndex}
            width={contentWidth}
          />
        </Box>
      );
    }
    if (mode === "command") {
      return (
        <Box position="absolute" marginLeft={Math.floor(columns / 4)} marginTop={2}>
          <CommandPalette
            query={commandQuery}
            results={commandResults}
            selectedIndex={commandSelectedIndex}
            width={Math.floor(columns / 2)}
            height={mainHeight}
          />
        </Box>
      );
    }
    if (mode === "input") {
      return (
        <Box position="absolute" marginLeft={Math.floor(columns / 4)} marginTop={Math.floor(rows / 3)}>
          <InputPrompt
            label={inputLabel}
            value={inputValue}
          />
        </Box>
      );
    }
    if (mode === "confirm") {
      return (
        <Box position="absolute" marginLeft={Math.floor(columns / 4)} marginTop={Math.floor(rows / 3)}>
          <Box borderStyle="round" borderColor="red" paddingX={1} flexDirection="column">
            <Text bold color="red">
              {confirmMessage}
            </Text>
          </Box>
        </Box>
      );
    }
    return null;
  };

  return (
    <Box flexDirection="column" width={columns} height={rows}>
      {/* Main content area */}
      <Box flexDirection="row" height={mainHeight}>
        {/* Left column: sidebar + preview */}
        <Box flexDirection="column" width={sidebarWidth}>
          <Sidebar
            vault={vault}
            visibleEntries={visibleEntries}
            selectedIndex={selectedIndex}
            width={sidebarWidth}
            height={sidebarMainHeight}
          />
          {showPreview && mode === "browse" && (
            <NotePreview
              note={previewNote}
              width={sidebarWidth}
              height={previewHeight}
            />
          )}
        </Box>

        {/* Right column: content */}
        {renderContentPane()}
      </Box>

      {/* Overlays */}
      {renderOverlay()}

      {/* Toast notifications */}
      {toasts.length > 0 && (
        <Box position="absolute" marginTop={rows - 5} marginLeft={sidebarWidth + 2}>
          <Toast messages={toasts} onExpire={removeToast} />
        </Box>
      )}

      {/* Search bar */}
      <SearchBar
        query={mode === "search" ? searchQuery : ""}
        isActive={mode === "search"}
        resultCount={mode === "search" ? (searchMode === "name" ? searchResults.length : contentResults.length) : undefined}
      />

      {/* Status bar */}
      <StatusBar
        mode={mode}
        notePath={activeNote?.relativePath}
        canGoBack={historyRef.current.canGoBack()}
        canGoForward={historyRef.current.canGoForward()}
      />
    </Box>
  );
}
