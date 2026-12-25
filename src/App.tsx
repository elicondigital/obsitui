import React, { useState, useCallback, useMemo, useEffect, useRef } from "react";
import { Box, Text, useApp, useInput } from "ink";
import * as fs from "node:fs";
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
  preserveExpanded,
} from "./lib/vault.js";
import { fuzzySearch, type FuzzyResult } from "./lib/fuzzy.js";
import { VaultIndex, type ContentSearchResult } from "./lib/cache.js";
import { getOrCreateDailyNote, getAdjacentDailyNote } from "./lib/daily.js";
import { createNote, renameNoteWithLinks, deleteNote, addTagToFrontmatter, appendLinkToNote } from "./lib/fileops.js";
import { captureToInbox } from "./lib/capture.js";
import { usePomodoro } from "./hooks/usePomodoro.js";
import { buildKanbanBoard, toggleTaskStatus, type KanbanBoard, type KanbanTask } from "./lib/kanban.js";
import {
  insertChar,
  insertNewline,
  deleteBack,
  deleteForward,
  moveCursor,
  openEditorFile,
  saveEditorFile,
  enterInsertMode,
  enterInsertAfter,
  enterInsertAtLineEnd,
  enterInsertAtLineStart,
  enterNormalMode,
  enterVisualMode,
  deleteLines,
  yankLines,
  pasteBelow,
  pasteAbove,
  openLineBelow,
  openLineAbove,
  joinLines,
  changeLine,
  deleteToEndOfLine,
  deleteToStartOfLine,
  changeToEndOfLine,
  deleteToPosition,
  changeToPosition,
  deleteVisualSelection,
  changeVisualSelection,
  yankVisualSelection,
  findNextWordStart,
  findWordEnd,
  findPrevWordStart,
  findMatchingBracket,
  findCharForward,
  findCharBackward,
  pushUndo,
  undo,
  redo,
  type EditorState,
  type RepeatableCommand,
} from "./lib/editor.js";
import { KanbanView, getColumnTasks } from "./components/KanbanView.js";
import { EditorView } from "./components/EditorView.js";
import { formatTime, phaseLabel } from "./lib/pomodoro.js";
import { readConfig, toggleBookmark, reorderBookmark, togglePin, renameInConfig } from "./lib/bookmarks.js";
import {
  listTemplates,
  readTemplate,
  applyTemplateVariables,
  type Template,
} from "./lib/templates.js";
import { NavigationHistory, type SerializedHistory } from "./lib/history.js";
import { buildGraph, buildLocalGraph } from "./lib/graph.js";
import type { BacklinkEntry } from "./lib/backlinks.js";
import type { TagEntry } from "./components/TagBrowser.js";
import type { Command } from "./components/CommandPalette.js";

import { Sidebar } from "./components/Sidebar.js";
import { NoteView, computeDisplayLineCount } from "./components/NoteView.js";
import { layoutPanes, movePane, type NoteSplit, type PaneKey } from "./lib/panes.js";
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
import { Toast, toastLines, type ToastMessage } from "./components/Toast.js";
import { BookmarksPanel } from "./components/BookmarksPanel.js";
import { TemplatePicker } from "./components/TemplatePicker.js";
import { useTerminalSize } from "./hooks/useTerminalSize.js";
import { useFileWatcher } from "./hooks/useFileWatcher.js";
import { ACCENT, TEXT_MUTED, TEXT_DIM, VERTICAL_BAR, VERTICAL_BAR_THIN, COLOR_ERROR, COLOR_WARNING, SEPARATOR_THIN, repeat } from "./theme.js";
import { loadAIConfig, isAIConfigured, isEmbeddingsConfigured } from "./lib/ai/config.js";
import {
  buildEmbeddingIndex,
  semanticSearch,
  findSimilarNotes,
  hasEmbeddingIndex,
  type SimilarNote,
} from "./lib/ai/embeddings.js";
import { ragChatStream } from "./lib/ai/rag.js";
import { summarizeNoteStream, getCachedSummary } from "./lib/ai/summarize.js";
import { suggestTags, suggestLinks, generateDailyContent, generateNote, type LinkSuggestion } from "./lib/ai/suggest.js";
import { saveConversation, loadChatHistory, loadConversation, deleteConversation, type ChatConversation, type ChatEntry } from "./lib/ai/chat-history.js";
import type { AIProviderConfig, ChatMessage } from "./lib/ai/provider.js";
import { createAgentSession, runAgentTurn, type AgentSession } from "./lib/ai/agent.js";
import { applyChanges, undoLastBatch, type Change } from "./lib/ai/changeset.js";
import { AIChatPanel } from "./components/AIChatPanel.js";
import { ChangesPanel, reviewDiffWidth, reviewPageSize, reviewRows } from "./components/ChangesPanel.js";
import { AISummaryPanel } from "./components/AISummaryPanel.js";
import { AISuggestionsBar } from "./components/AISuggestionsBar.js";
import { HelpPanel } from "./components/HelpPanel.js";
import { OutlinePanel } from "./components/OutlinePanel.js";
import { extractHeadings } from "./lib/outline.js";

// ─── App Props (supports editor unmount/re-render pattern) ───

export interface AppState {
  activeNotePath?: string;
  selectedIndex?: number;
  mode?: Mode;
  history?: SerializedHistory;
  agent?: AgentSession;
  chatMessages?: ChatEntry[];
  conversationId?: string | null;
  chatOpen?: boolean;
  split?: SplitState | null;
}

/** The second note pane; the focused one is always `activeNote`. */
interface SplitState extends NoteSplit {
  note: VaultNote;
  scroll: number;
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
  { id: "graph",        label: "Global Graph",          shortcut: "Ctrl+G",  description: "Show full vault graph" },
  { id: "local-graph",  label: "Local Graph",           shortcut: "Ctrl+G",  description: "Show graph around current note" },
  { id: "new-note",     label: "New Note",             shortcut: "n",       description: "Create a new note" },
  { id: "rename",       label: "Rename Note",          shortcut: "R",       description: "Rename the current note" },
  { id: "delete",       label: "Delete Note",          shortcut: "D",       description: "Delete the current note" },
  { id: "edit",         label: "Edit in $EDITOR",      shortcut: "e",       description: "Open note in external editor" },
  { id: "follow-link",  label: "Follow Link",          shortcut: "Tab",     description: "Select and follow a [[wiki-link]]" },
  { id: "daily-prev",   label: "Previous Daily Note",  shortcut: "[",       description: "Navigate to previous daily note" },
  { id: "daily-next",   label: "Next Daily Note",      shortcut: "]",       description: "Navigate to next daily note" },
  { id: "bookmarks",    label: "Bookmarks",             shortcut: "m",       description: "Open bookmarked notes" },
  { id: "bookmark-toggle", label: "Toggle Bookmark",    shortcut: "B",       description: "Bookmark/unbookmark current note" },
  { id: "refresh",      label: "Refresh Vault",        shortcut: "Ctrl+R",  description: "Rescan the vault" },
  { id: "history-back", label: "Go Back",              shortcut: "Ctrl+O",  description: "Go to previous note in history" },
  { id: "history-fwd",  label: "Go Forward",           shortcut: "Ctrl+I",  description: "Go to next note in history" },
  { id: "ai-chat",       label: "AI Chat",              shortcut: "Ctrl+Y",  description: "Ask your vault, or have it propose changes" },
  { id: "ai-review",     label: "Review AI Changes",    shortcut: "",        description: "Review changes the AI proposed" },
  { id: "ai-undo",       label: "Undo AI Changes",      shortcut: "",        description: "Undo the last batch of applied AI changes" },
  { id: "ai-summary",    label: "AI Summary",           shortcut: "s",       description: "Summarize current note with AI" },
  { id: "ai-suggestions",label: "AI Suggestions",       shortcut: "S",       description: "Get AI tag & link suggestions" },
  { id: "ai-generate",   label: "AI Generate Note",     shortcut: "",        description: "Generate a note from a prompt" },
  { id: "ai-build-index",label: "Build AI Index",       shortcut: "Ctrl+E",  description: "Build or rebuild embedding index" },
  { id: "ai-similar",    label: "Similar Notes",        shortcut: "Ctrl+N",  description: "Find notes similar to current" },
  { id: "capture",       label: "Quick Capture",        shortcut: "Ctrl+X",  description: "Capture a quick thought to Inbox" },
  { id: "delete-chat",   label: "Delete Chat",          shortcut: "Ctrl+T",  description: "Delete the current AI chat conversation" },
  { id: "split-v",       label: "Split Side by Side",   shortcut: "Ctrl+W v", description: "Show two notes side by side" },
  { id: "split-s",       label: "Split Stacked",        shortcut: "Ctrl+W s", description: "Show two notes one above the other" },
  { id: "split-close",   label: "Close Pane",           shortcut: "Ctrl+W c", description: "Close the focused pane" },
  { id: "toggle-sidebar", label: "Toggle Sidebar",      shortcut: "Ctrl+W b", description: "Hide the sidebar while reading or chatting" },
  { id: "pomodoro-start",label: "Start Pomodoro",       shortcut: "",        description: "Start a 25-minute focus session" },
  { id: "pomodoro-stop", label: "Stop Pomodoro",        shortcut: "",        description: "Stop the current Pomodoro timer" },
  { id: "pomodoro-skip", label: "Skip Pomodoro Phase",  shortcut: "",        description: "Skip to the next phase (work/break)" },
  { id: "kanban",        label: "Kanban Board",         shortcut: "Ctrl+B",  description: "View tasks as a kanban board" },
  { id: "toggle-pin",    label: "Toggle Pin Note",      shortcut: "P",       description: "Pin/unpin note at top of sidebar" },
  { id: "outline",        label: "Outline / TOC",        shortcut: "O",       description: "Show heading outline for current note" },
  { id: "help",          label: "Help",                 shortcut: "?",       description: "Show keyboard shortcuts" },
];

// ─── Main App ───

export function App({ vaultPath, onEditFile, initialState, onStateChange }: AppProps) {
  const { exit: exitApp } = useApp();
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
  // View-mode in-note search (/ like vim)
  const [viewSearchActive, setViewSearchActive] = useState(false);
  const [viewSearchQuery, setViewSearchQuery] = useState("");
  const [viewSearchMatchIdx, setViewSearchMatchIdx] = useState(0);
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
  // (folder toggles also replace `vault`, but reuse the same note objects)
  const indexedNotesRef = useRef<VaultNote[]>([]);
  useEffect(() => {
    const notes = flattenNotes(vault);
    const indexed = indexedNotesRef.current;
    if (notes.length > 0 && notes.length === indexed.length && notes.every((n, i) => n === indexed[i])) return;
    indexedNotesRef.current = notes;
    vaultIndexRef.current = new VaultIndex(vault);
  }, [vault]);

  // ─── Navigation history ───
  const historyRef = useRef<NavigationHistory>(null as unknown as NavigationHistory);
  if (historyRef.current === null) {
    const nav = new NavigationHistory();
    if (initialState?.history) {
      const notes = flattenNotes(scanVault(vaultPath));
      nav.restore(initialState.history, (p) => notes.find((n) => n.path === p));
    }
    historyRef.current = nav;
  }

  // ─── Fuzzy finder state ───
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<FuzzyResult<VaultNote>[]>([]);
  const [searchSelectedIndex, setSearchSelectedIndex] = useState(0);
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
  const [graphLocalNote, setGraphLocalNote] = useState<string | null>(null);

  // ─── Kanban state ───
  const [kanbanBoard, setKanbanBoard] = useState<KanbanBoard>({ todo: [], inProgress: [], done: [] });
  const [kanbanColumn, setKanbanColumn] = useState(0);
  const [kanbanRow, setKanbanRow] = useState(0);

  // ─── Editor state ───
  const [editorState, setEditorState] = useState<EditorState | null>(null);
  const [editorFindCharDir, setEditorFindCharDir] = useState<"f" | "F" | null>(null);
  const editorInsertAccum = useRef<string>("");
  const editorBaselineRef = useRef(""); // file text when opened/last saved, to detect outside changes
  const [editorCommandLine, setEditorCommandLine] = useState<string | null>(null); // null = not in command mode

  // ─── Bookmark state ───
  const [bookmarkNotes, setBookmarkNotes] = useState<VaultNote[]>([]);
  const [bookmarkSelectedIndex, setBookmarkSelectedIndex] = useState(0);
  const [bookmarkedPaths, setBookmarkedPaths] = useState<Set<string>>(() => {
    const config = readConfig(absVaultPath);
    return new Set(config.bookmarks);
  });
  const [pinnedPaths, setPinnedPaths] = useState<Set<string>>(() => {
    const config = readConfig(absVaultPath);
    return new Set(config.pinnedNotes);
  });

  // ─── Template picker state ───
  const [availableTemplates, setAvailableTemplates] = useState<Template[]>([]);
  const [templateSelectedIndex, setTemplateSelectedIndex] = useState(0);
  const [pendingNoteName, setPendingNoteName] = useState("");

  // ─── Toast state ───
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastIdRef = useRef(0);
  const semanticSearchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const addToast = useCallback((text: string, type: ToastMessage["type"] = "info") => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev, { id, text, type }]);
  }, []);
  const removeToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // ─── AI state ───
  const [aiConfig, setAiConfig] = useState<AIProviderConfig | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatEntry[]>(initialState?.chatMessages ?? []);
  const [chatStatus, setChatStatus] = useState("");
  const chatAbortRef = useRef<AbortController | null>(null);
  const agentRef = useRef<AgentSession>(initialState?.agent ?? createAgentSession());
  const [pendingChanges, setPendingChanges] = useState<Change[]>(agentRef.current.changes);
  const [reviewExcluded, setReviewExcluded] = useState<ReadonlySet<string>>(new Set());
  const [reviewIndex, setReviewIndex] = useState(0);
  const [reviewScroll, setReviewScroll] = useState(0);
  const quitWarnedRef = useRef(false);
  const [chatInput, setChatInput] = useState("");
  const [chatStreaming, setChatStreaming] = useState(false);
  const [chatStreamingText, setChatStreamingText] = useState("");
  const [chatSources, setChatSources] = useState<VaultNote[]>([]);
  const [currentConversationId, setCurrentConversationId] = useState<string | null>(initialState?.conversationId ?? null);
  const [chatHistoryList, setChatHistoryList] = useState<ChatConversation[]>([]);
  const [chatScrollOffset, setChatScrollOffset] = useState<number | null>(null); // null = auto-scroll to bottom
  const [summaryText, setSummaryText] = useState("");
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryScrollOffset, setSummaryScrollOffset] = useState(0);
  const [suggestedTags, setSuggestedTags] = useState<string[]>([]);
  const [suggestedLinks, setSuggestedLinks] = useState<LinkSuggestion[]>([]);
  const [suggestionsSelectedIndex, setSuggestionsSelectedIndex] = useState(0);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [embeddingIndexBuilt, setEmbeddingIndexBuilt] = useState(false);
  const [embeddingIndexBuilding, setEmbeddingIndexBuilding] = useState(false);
  const [searchMode, setSearchMode] = useState<"name" | "content" | "semantic">("name");
  const [semanticResults, setSemanticResults] = useState<SimilarNote[]>([]);

  // ─── Help state ───
  const [helpScrollOffset, setHelpScrollOffset] = useState(0);
  const [prevMode, setPrevMode] = useState<Mode>("browse");

  // ─── Outline state ───
  const [outlineSelectedIndex, setOutlineSelectedIndex] = useState(0);

  // Load AI config on mount
  useEffect(() => {
    const config = loadAIConfig(absVaultPath);
    setAiConfig(config);
    setEmbeddingIndexBuilt(hasEmbeddingIndex(absVaultPath));
  }, [absVaultPath]);

  // ─── Panes ───
  const [split, setSplit] = useState<SplitState | null>(initialState?.split ?? null);
  const [chatOpen, setChatOpen] = useState(initialState?.chatOpen ?? false);
  const [windowPending, setWindowPending] = useState(false); // Ctrl+W pressed, waiting for the next key
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const modeRef = useRef(mode);
  modeRef.current = mode;

  // ─── Layout ───
  const showSidebar = !sidebarHidden || mode === "browse";
  const sidebarWidth = showSidebar ? Math.max(25, Math.floor(columns * 0.25)) : 0;
  const contentWidth = columns - sidebarWidth - (showSidebar ? 1 : 0); // -1 for vertical separator
  const searchBarHeight = mode === "search" || viewSearchActive ? 1 : 0;
  const statusBarHeight = 1;
  const mainHeight = rows - searchBarHeight - statusBarHeight;
  const previewHeight = showPreview ? Math.max(6, Math.floor(rows * 0.25)) : 0;
  const sidebarMainHeight = mainHeight - previewHeight;

  // These need the whole content area, whatever panes are open
  const fullWidthMode = ["help", "graph", "kanban", "ai-review"].includes(mode);
  const chatFocused = mode === "ai-chat";
  const panes = layoutPanes(contentWidth, mainHeight, {
    split: activeNote ? split : null,
    chatOpen: chatOpen || chatFocused,
    focus: chatFocused ? "chat" : "note",
  });
  if (chatFocused && !activeNote) panes.chatWidth = contentWidth;

  // Scroll the active note, stopping at its real end so the next key always responds
  const scrollNote = (to: (offset: number) => number) => {
    const { width, height } = panes.active;
    const lines = activeNote?.content ? computeDisplayLineCount(activeNote.content, width - 4) : 0;
    const max = Math.max(0, lines - (height - 3));
    setNoteScrollOffset((o) => Math.max(0, Math.min(to(Math.min(o, max)), max)));
  };

  const visibleEntries = useMemo(() => flattenVisible(vault), [vault]);
  const allNotes = useMemo(() => flattenNotes(vault), [vault]);

  // Keep the selection in range when the tree shrinks
  useEffect(() => {
    setSelectedIndex((prev) => Math.min(prev, Math.max(0, visibleEntries.length - 1)));
  }, [visibleEntries]);

  // ─── Pinned notes resolved from paths ───
  const pinnedNotes = useMemo(() => {
    if (pinnedPaths.size === 0) return [];
    return Array.from(pinnedPaths)
      .map((p) => allNotes.find((n) => n.relativePath === p))
      .filter((n): n is VaultNote => n != null);
  }, [pinnedPaths, allNotes]);

  // ─── In-note search match lines ───
  const viewSearchMatches = useMemo(() => {
    if (!viewSearchActive || !viewSearchQuery || !activeNote?.content) return [];
    const lines = activeNote.content.split("\n");
    const query = viewSearchQuery.toLowerCase();
    const matches: number[] = [];
    for (let i = 0; i < lines.length; i++) {
      if (lines[i]!.toLowerCase().includes(query)) {
        matches.push(i);
      }
    }
    return matches;
  }, [viewSearchActive, viewSearchQuery, activeNote]);

  // Auto-scroll to first match when search matches change
  useEffect(() => {
    if (viewSearchMatches.length > 0 && viewSearchActive) {
      setNoteScrollOffset(viewSearchMatches[0]!);
      setViewSearchMatchIdx(0);
    }
  }, [viewSearchMatches, viewSearchActive]);

  // ─── Memoized graph for key handler ───
  const currentGraph = useMemo(() => {
    if (mode !== "graph") return null;
    return graphLocalNote ? buildLocalGraph(vault, graphLocalNote) : buildGraph(vault);
  }, [vault, graphLocalNote, mode]);

  // ─── Outline headings for current note ───
  const outlineHeadings = useMemo(() => {
    if (!activeNote?.content) return [];
    return extractHeadings(activeNote.content);
  }, [activeNote]);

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
      history: historyRef.current.serialize(),
      agent: agentRef.current,
      chatMessages,
      conversationId: currentConversationId,
      chatOpen,
      split,
    });
  }, [activeNote, selectedIndex, mode, onStateChange, chatMessages, currentConversationId, chatOpen, split]);

  // Quitting would lose proposed changes, so ask twice
  const exit = useCallback(() => {
    if (agentRef.current.changes.length > 0 && !quitWarnedRef.current) {
      quitWarnedRef.current = true;
      addToast("AI changes are waiting for review and will be lost. Press q again to quit", "warning");
      return;
    }
    exitApp();
  }, [exitApp, addToast]);

  // ─── Helpers ───
  const refreshVault = useCallback(() => {
    const newVault = scanVault(vaultPath);
    setVault((prev) => preserveExpanded(prev, newVault));
    // Pick up outside edits to the open note, keeping identity if unchanged
    setActiveNote((prev) => {
      if (!prev || !fs.existsSync(prev.path)) return prev;
      const reloaded = loadNote(prev);
      return JSON.stringify(reloaded) === JSON.stringify(prev) ? prev : reloaded;
    });
    setSplit((prev) => prev && (fs.existsSync(prev.note.path) ? { ...prev, note: loadNote(prev.note) } : null));
  }, [vaultPath]);

  // ─── File watcher: auto-refresh vault on disk changes ───
  useFileWatcher(absVaultPath, refreshVault);

  // ─── Pomodoro timer ───
  const pomodoro = usePomodoro(undefined, (completedPhase) => {
    if (completedPhase.phase === "work") {
      addToast(`Focus session done! Take a break.`, "success");
    } else {
      addToast(`Break over — time to focus!`, "info");
    }
  });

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
    setSemanticResults([]);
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
      const { note, created } = getOrCreateDailyNote(absVaultPath, vault);
      refreshVault();
      openNote(note);

      // Auto-fill with AI content if this is a newly created daily note
      if (created && aiConfig) {
        const freshVault = scanVault(vaultPath);
        const allNts = flattenNotes(freshVault);
        // Find yesterday's note
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const yesterdayStr = yesterday.toISOString().split("T")[0]!;
        const yesterdayNote = allNts.find((n) => n.name === yesterdayStr) ?? null;
        // Get recently modified notes (exclude daily notes)
        const recentNotes = allNts
          .filter((n) => !/^\d{4}-\d{2}-\d{2}$/.test(n.name))
          .slice(0, 5);

        generateDailyContent(aiConfig, yesterdayNote, recentNotes)
          .then((content) => {
            if (content) {
              fs.appendFileSync(note.path, `\n## AI Daily Brief\n\n${content}\n`);
              // Reload the note to show new content
              const reloaded = loadNote(note);
              setActiveNote(reloaded);
              addToast("AI daily brief added", "success");
            }
          })
          .catch(() => {
            // Silently skip — AI is optional
          });
      }
    } catch (err) {
      addToast(`Failed to open daily note: ${(err as Error).message}`, "error");
    }
  }, [absVaultPath, vaultPath, vault, refreshVault, openNote, addToast, aiConfig]);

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

  const openBookmarks = useCallback(() => {
    const config = readConfig(absVaultPath);
    const resolved: VaultNote[] = [];
    for (const relPath of config.bookmarks) {
      const note = allNotes.find((n) => n.relativePath === relPath);
      if (note) resolved.push(note);
    }
    setBookmarkNotes(resolved);
    setBookmarkSelectedIndex(0);
    setMode("bookmarks");
  }, [absVaultPath, allNotes]);

  const toggleBookmarkForNote = useCallback(() => {
    if (!activeNote) {
      addToast("Open a note first", "info");
      return;
    }
    let isNowBookmarked: boolean;
    try {
      isNowBookmarked = toggleBookmark(absVaultPath, activeNote.relativePath);
    } catch (err) {
      addToast((err as Error).message, "error");
      return;
    }
    // Update the bookmarked paths set
    setBookmarkedPaths((prev) => {
      const next = new Set(prev);
      if (isNowBookmarked) {
        next.add(activeNote.relativePath);
      } else {
        next.delete(activeNote.relativePath);
      }
      return next;
    });
    addToast(
      isNowBookmarked
        ? `Bookmarked "${activeNote.name}"`
        : `Removed bookmark "${activeNote.name}"`,
      isNowBookmarked ? "success" : "info",
    );
  }, [absVaultPath, activeNote, addToast]);

  const togglePinForNote = useCallback(() => {
    if (!activeNote) {
      addToast("Open a note first", "info");
      return;
    }
    let isNowPinned: boolean;
    try {
      isNowPinned = togglePin(absVaultPath, activeNote.relativePath);
    } catch (err) {
      addToast((err as Error).message, "error");
      return;
    }
    setPinnedPaths((prev) => {
      const next = new Set(prev);
      if (isNowPinned) {
        next.add(activeNote.relativePath);
      } else {
        next.delete(activeNote.relativePath);
      }
      return next;
    });
    addToast(
      isNowPinned
        ? `Pinned "${activeNote.name}"`
        : `Unpinned "${activeNote.name}"`,
      isNowPinned ? "success" : "info",
    );
  }, [absVaultPath, activeNote, addToast]);

  // ─── AI helpers ───

  const requireAI = useCallback((): AIProviderConfig | null => {
    if (!aiConfig || !isAIConfigured(aiConfig)) {
      addToast("AI not configured. Set ANTHROPIC_API_KEY or configure in .obsitui.json", "warning");
      return null;
    }
    return aiConfig;
  }, [aiConfig, addToast]);

  const openAIChat = useCallback(() => {
    if (!requireAI()) return;
    if (chatOpen) {
      setMode("ai-chat"); // already docked: just focus it, keeping any draft
      return;
    }
    setChatOpen(true);
    if (aiConfig?.chatProvider !== "anthropic" && !embeddingIndexBuilt) {
      addToast("No embedding index — using keyword search. Run Ctrl+E for better results.", "info");
    }
    setChatInput("");
    setChatSources([]);
    setChatScrollOffset(null);
    // Load chat history list
    setChatHistoryList(loadChatHistory(absVaultPath));
    setMode("ai-chat");
  }, [requireAI, chatOpen, aiConfig, embeddingIndexBuilt, addToast, absVaultPath]);

  // Switch to another conversation, or a new one. Proposed changes stay pending.
  const switchConversation = useCallback((id: string | null, messages: ChatMessage[]) => {
    setChatMessages(messages);
    setCurrentConversationId(id);
    setChatSources([]);
    setChatStreamingText("");
    setChatScrollOffset(null);
    agentRef.current = { ...createAgentSession(messages), changes: agentRef.current.changes };
  }, []);

  const sendAgentMessage = useCallback(async (config: AIProviderConfig, text: string) => {
    const log: ChatEntry[] = [...chatMessages, { role: "user", content: text }];
    const abort = new AbortController();
    const session = agentRef.current;
    let streamed = "";
    const flush = () => {
      if (streamed.trim()) log.push({ role: "assistant", content: streamed });
      streamed = "";
      setChatStreamingText("");
      setChatMessages([...log]);
    };

    chatAbortRef.current = abort;
    setChatStreaming(true);
    flush();
    try {
      await runAgentTurn({
        vaultPath: absVaultPath,
        config,
        session,
        text,
        openNote: activeNote?.relativePath,
        semanticSearch:
          embeddingIndexBuilt && isEmbeddingsConfigured(config)
            ? async (query) => (await semanticSearch(absVaultPath, config, query, allNotes, 10)).map((r) => r.note)
            : undefined,
        signal: abort.signal,
        onEvent: (event) => {
          if (event.type === "text") {
            streamed += event.text;
            setChatStreamingText(streamed);
          } else if (event.type === "status") {
            setChatStatus(event.text);
          } else {
            flush();
            log.push({ role: "activity", content: event.text, isError: event.isError });
            setChatMessages([...log]);
            setPendingChanges(session.changes);
          }
        },
      });
      flush();
    } catch (err) {
      flush();
      const content = abort.signal.aborted ? "Stopped" : (err as Error).message;
      log.push({ role: "activity", content, isError: !abort.signal.aborted });
      setChatMessages([...log]);
    } finally {
      chatAbortRef.current = null;
      setChatStreaming(false);
      setChatStatus("");
      setPendingChanges(session.changes);
      if (modeRef.current !== "ai-chat" && modeRef.current !== "ai-review") {
        const n = session.changes.length;
        addToast(n > 0 ? `AI finished: ${n} change${n === 1 ? "" : "s"} to review (Ctrl+Y, then Tab)` : "AI finished", "info");
      }
    }
    try {
      const saved = log.filter((m): m is ChatMessage => m.role !== "activity");
      setCurrentConversationId(saveConversation(absVaultPath, saved, currentConversationId));
    } catch (err) {
      addToast(`Could not save the chat: ${(err as Error).message}`, "error");
    }
  }, [chatMessages, absVaultPath, activeNote, embeddingIndexBuilt, allNotes, currentConversationId, addToast]);

  // ─── Reviewing AI changes ───

  const updatePending = useCallback((changes: Change[], notice?: string) => {
    agentRef.current.changes = changes;
    if (notice) agentRef.current.notices.push(notice);
    quitWarnedRef.current = false;
    setPendingChanges(changes);
    setReviewExcluded((prev) => new Set([...prev].filter((p) => changes.some((c) => c.path === p))));
    setReviewIndex((i) => Math.max(0, Math.min(i, changes.length - 1)));
    setReviewScroll(0);
  }, []);

  const openReview = useCallback(() => {
    setReviewIndex(0);
    setReviewScroll(0);
    setMode("ai-review");
  }, []);

  // Point bookmarks, pins and the open note at where notes are now
  const syncAfterChanges = useCallback((changes: Change[], undone: boolean) => {
    for (const c of changes) {
      if (!c.from) continue;
      const [from, to] = undone ? [c.path, c.from] : [c.from, c.path];
      try {
        renameInConfig(absVaultPath, from, to);
      } catch (err) {
        addToast((err as Error).message, "warning");
      }
      const moved = { path: path.join(absVaultPath, to), relativePath: to, name: path.parse(to).name };
      setActiveNote((prev) => (prev?.relativePath === from ? loadNote(moved) : prev));
      setSplit((prev) => (prev?.note.relativePath === from ? { ...prev, note: loadNote(moved) } : prev));
    }
    const config = readConfig(absVaultPath);
    setBookmarkedPaths(new Set(config.bookmarks));
    setPinnedPaths(new Set(config.pinnedNotes));
    refreshVault();
    // An open editor keeps its note even if deleted, so its text is not lost
    if (!editorState) setActiveNote((prev) => (prev && !fs.existsSync(prev.path) ? null : prev));
  }, [absVaultPath, addToast, refreshVault, editorState]);

  // ─── Pane commands ───

  // The mode a note pane is in when it has focus
  const noteMode: Mode = editorState ? "edit" : activeNote ? "view" : "browse";

  const activateOtherNote = useCallback((keepBoth: boolean) => {
    if (!split) return;
    setActiveNote(split.note);
    setNoteScrollOffset(split.scroll);
    setViewSearchActive(false);
    setViewSearchQuery("");
    setSplit(keepBoth && activeNote ? { dir: split.dir, activeFirst: !split.activeFirst, note: activeNote, scroll: noteScrollOffset } : null);
    setMode("view");
  }, [split, activeNote, noteScrollOffset]);

  const splitNote = useCallback((dir: NoteSplit["dir"]) => {
    if (!activeNote) {
      addToast("Open a note first", "info");
      return;
    }
    const room = layoutPanes(contentWidth, mainHeight, { split: { dir, activeFirst: true }, chatOpen, focus: "note" });
    if (!room.other) {
      addToast(dir === "v" ? "Not enough width. Try Ctrl+W b to hide the sidebar, or Ctrl+W s" : "Not enough height to split", "info");
      return;
    }
    setSplit((prev) => (prev ? { ...prev, dir } : { dir, activeFirst: true, note: activeNote, scroll: noteScrollOffset }));
  }, [activeNote, noteScrollOffset, contentWidth, mainHeight, chatOpen, addToast]);

  const closePane = useCallback(() => {
    if (chatFocused) {
      if (chatAbortRef.current) {
        addToast("Press Esc to stop the reply first", "info");
        return;
      }
      setChatOpen(false);
      setMode(noteMode);
    } else if (editorState) {
      addToast("Close the editor first", "info");
    } else if (split) {
      activateOtherNote(false);
    } else if (chatOpen) {
      if (chatAbortRef.current) addToast("The AI is still replying", "info");
      else setChatOpen(false);
    } else {
      addToast("Only one pane is open", "info");
    }
  }, [chatFocused, noteMode, editorState, split, chatOpen, activateOtherNote, addToast]);

  /** The key after Ctrl+W, as in vim. */
  const handleWindowKey = (raw: string) => {
    const name = raw.toLowerCase();
    if (["w", "h", "j", "k", "l"].includes(name)) {
      const move = movePane({ split, chatOpen: chatOpen || chatFocused, focus: chatFocused ? "chat" : "note" }, name as PaneKey);
      if (!move) return;
      if (move.focus === "chat") setMode("ai-chat");
      else if (!move.swap) setMode(noteMode);
      else if (editorState) addToast("Close the editor first", "info");
      else activateOtherNote(true);
    } else if (name === "v" || name === "s") splitNote(name);
    else if (name === "c" || name === "q") closePane();
    else if (name === "o") {
      setSplit(null);
      if (!chatFocused && !chatAbortRef.current) setChatOpen(false);
    } else if (name === "b") setSidebarHidden((h) => !h);
  };

  const applyReviewed = useCallback(() => {
    const pending = agentRef.current.changes;
    const chosen = pending.filter((c) => !reviewExcluded.has(c.path));
    if (chosen.length === 0) {
      addToast("Nothing is ticked", "info");
      return;
    }
    const result = applyChanges(absVaultPath, chosen);
    if (!result.ok && result.conflicts.length > 0) {
      addToast(`Nothing applied. Changed on disk since: ${result.conflicts.join(", ")}. Discard or untick`, "error");
      return;
    }
    const done = result.ok ? chosen : chosen.filter((c) => result.applied.includes(c.path));
    if (done.length > 0) {
      updatePending(
        pending.filter((c) => !done.includes(c)),
        `The user applied your proposed changes to: ${done.map((c) => c.path).join(", ")}.`,
      );
      syncAfterChanges(done, false);
    }
    if (result.ok) addToast(`Applied ${done.length} change${done.length === 1 ? "" : "s"}. Press u to undo`, "success");
    else addToast(`Stopped after ${done.length} of ${chosen.length}: ${result.error}`, "error");
  }, [absVaultPath, reviewExcluded, addToast, updatePending, syncAfterChanges]);

  const undoApplied = useCallback(() => {
    const result = undoLastBatch(absVaultPath);
    if (!result.ok) {
      addToast(result.error, "warning");
      return;
    }
    agentRef.current.notices.push(`The user undid your applied changes to: ${result.changes.map((c) => c.path).join(", ")}.`);
    syncAfterChanges(result.changes, true);
    addToast(`Undid ${result.count} change${result.count === 1 ? "" : "s"}`, "success");
  }, [absVaultPath, addToast, syncAfterChanges]);

  const sendChatMessage = useCallback(async () => {
    const config = requireAI();
    if (!config || !chatInput.trim() || chatStreaming) return;

    if (config.chatProvider === "anthropic") {
      setChatInput("");
      await sendAgentMessage(config, chatInput.trim());
      return;
    }

    // Other providers: answer from retrieved notes, without tools
    const userMessage: ChatMessage = { role: "user", content: chatInput.trim() };
    const earlier = chatMessages.filter((m): m is ChatMessage => m.role !== "activity");
    const updatedMessages = [...earlier, userMessage];
    setChatMessages(updatedMessages);
    setChatInput("");
    setChatStreaming(true);
    setChatStreamingText("");
    setChatSources([]);

    try {
      const result = await ragChatStream(
        absVaultPath,
        config,
        userMessage.content,
        allNotes.map((n) => (n.content ? n : loadNote(n))),
        earlier, // history (without the new message)
        (chunk, done) => {
          if (!done) {
            setChatStreamingText((prev) => prev + chunk);
          }
        },
      );
      const newMessages: ChatMessage[] = [...updatedMessages, { role: "assistant", content: result.response }];
      setChatMessages(newMessages);
      setChatSources(result.sources);
      setChatStreamingText("");
      // Persist conversation to disk
      const convId = saveConversation(absVaultPath, newMessages, currentConversationId);
      setCurrentConversationId(convId);
    } catch (err) {
      addToast(`AI error: ${(err as Error).message}`, "error");
    } finally {
      setChatStreaming(false);
    }
  }, [requireAI, chatInput, chatStreaming, chatMessages, absVaultPath, allNotes, addToast, currentConversationId, sendAgentMessage]);

  const openAISummary = useCallback(async () => {
    const config = requireAI();
    if (!config || !activeNote?.content) {
      if (!activeNote) addToast("Open a note first", "info");
      return;
    }

    setMode("ai-summary");
    setSummaryText("");
    setSummaryLoading(true);
    setSummaryScrollOffset(0);

    // Check cache first
    const cached = getCachedSummary(absVaultPath, activeNote.relativePath, activeNote.content);
    if (cached) {
      setSummaryText(cached);
      setSummaryLoading(false);
      return;
    }

    try {
      await summarizeNoteStream(
        absVaultPath,
        config,
        activeNote.relativePath,
        activeNote.name,
        activeNote.content,
        (chunk, done) => {
          if (!done) {
            setSummaryText((prev) => prev + chunk);
          } else {
            setSummaryLoading(false);
          }
        },
      );
    } catch (err) {
      addToast(`Summary error: ${(err as Error).message}`, "error");
      setSummaryLoading(false);
    }
  }, [requireAI, activeNote, absVaultPath, addToast]);

  const openAISuggestions = useCallback(async () => {
    const config = requireAI();
    if (!config || !activeNote?.content) {
      if (!activeNote) addToast("Open a note first", "info");
      return;
    }

    setMode("ai-suggestions");
    setSuggestedTags([]);
    setSuggestedLinks([]);
    setSuggestionsSelectedIndex(0);
    setSuggestionsLoading(true);

    try {
      const idx = getVaultIndex();
      const existingTags = idx.getTags().map((t) => t.tag);

      const [tags, links] = await Promise.all([
        suggestTags(config, activeNote.name, activeNote.content, existingTags),
        suggestLinks(
          config,
          activeNote.name,
          activeNote.content,
          activeNote.links ?? [],
          allNotes.map((n) => n.name),
        ),
      ]);

      setSuggestedTags(tags);
      setSuggestedLinks(links);
    } catch (err) {
      addToast(`Suggestions error: ${(err as Error).message}`, "error");
    } finally {
      setSuggestionsLoading(false);
    }
  }, [requireAI, activeNote, allNotes, getVaultIndex, addToast]);

  const buildIndex = useCallback(async () => {
    const config = aiConfig;
    if (!config || !isEmbeddingsConfigured(config)) {
      addToast("Embeddings not configured. Set OPENAI_API_KEY or use Ollama", "warning");
      return;
    }

    if (embeddingIndexBuilding) {
      addToast("Index build already in progress", "info");
      return;
    }

    setEmbeddingIndexBuilding(true);
    addToast("Building embedding index...", "info");

    try {
      const loadedNotes = allNotes.map((n) => (n.content ? n : loadNote(n)));
      const count = await buildEmbeddingIndex(
        absVaultPath,
        config,
        loadedNotes,
        (done, total) => {
          // Progress updates could be shown via toast
          if (done === total) {
            addToast(`Indexed ${total} notes`, "success");
          }
        },
      );

      setEmbeddingIndexBuilt(true);
      if (count === 0) {
        addToast("Index up to date (no changes)", "success");
      }
    } catch (err) {
      addToast(`Index build failed: ${(err as Error).message}`, "error");
    } finally {
      setEmbeddingIndexBuilding(false);
    }
  }, [aiConfig, embeddingIndexBuilding, allNotes, absVaultPath, addToast]);

  const runSemanticSearch = useCallback(async (query: string) => {
    const config = aiConfig;
    if (!config || !isEmbeddingsConfigured(config)) return;
    if (!query.trim()) {
      setSemanticResults([]);
      return;
    }

    try {
      const results = await semanticSearch(absVaultPath, config, query, allNotes);
      setSemanticResults(results);
    } catch (err) {
      addToast(`Semantic search error: ${(err as Error).message}`, "error");
    }
  }, [aiConfig, absVaultPath, allNotes, addToast]);

  const debouncedSemanticSearch = useCallback((query: string) => {
    if (semanticSearchTimerRef.current) {
      clearTimeout(semanticSearchTimerRef.current);
    }
    semanticSearchTimerRef.current = setTimeout(() => {
      runSemanticSearch(query);
      semanticSearchTimerRef.current = null;
    }, 300);
  }, [runSemanticSearch]);

  const showSimilarNotes = useCallback(() => {
    if (!activeNote) {
      addToast("Open a note first", "info");
      return;
    }
    if (!embeddingIndexBuilt) {
      addToast("Build embedding index first (Ctrl+E)", "info");
      return;
    }

    const similar = findSimilarNotes(absVaultPath, activeNote.relativePath, allNotes);
    if (similar.length === 0) {
      addToast("No similar notes found", "info");
      return;
    }

    // Show similar notes in fuzzy finder with semantic mode
    setSearchMode("semantic");
    setSemanticResults(similar);
    setSearchQuery("");
    setSearchSelectedIndex(0);
    setMode("search");
  }, [activeNote, embeddingIndexBuilt, absVaultPath, allNotes, addToast]);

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
          setGraphLocalNote(null);
          setMode("graph");
          break;
        case "local-graph":
          if (activeNote) {
            setGraphSelectedNode(0);
            setGraphLocalNote(activeNote.name);
            setMode("graph");
          } else {
            addToast("Open a note first", "info");
          }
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
            setConfirmMessage(`Move "${activeNote.name}" to .trash? (y/n)`);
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
        case "bookmarks":
          openBookmarks();
          break;
        case "bookmark-toggle":
          toggleBookmarkForNote();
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
        case "ai-chat":
          openAIChat();
          break;
        case "split-v":
          splitNote("v");
          break;
        case "split-s":
          splitNote("s");
          break;
        case "split-close":
          closePane();
          break;
        case "toggle-sidebar":
          setSidebarHidden((h) => !h);
          break;
        case "ai-review":
          openReview();
          break;
        case "ai-undo":
          undoApplied();
          break;
        case "ai-summary":
          openAISummary();
          break;
        case "ai-suggestions":
          openAISuggestions();
          break;
        case "ai-generate":
          if (requireAI()) {
            setInputLabel("AI Generate: describe the note");
            setInputValue("");
            setInputAction("ai-generate");
            setMode("input");
          }
          break;
        case "ai-build-index":
          buildIndex();
          break;
        case "ai-similar":
          showSimilarNotes();
          break;
        case "capture":
          setInputLabel("Quick capture");
          setInputValue("");
          setInputAction("capture");
          setMode("input");
          break;
        case "pomodoro-start":
          if (pomodoro.state.running) {
            addToast("Pomodoro already running", "info");
          } else {
            pomodoro.start();
            addToast("Pomodoro started — 25 min focus!", "success");
          }
          break;
        case "pomodoro-stop":
          if (pomodoro.state.running) {
            pomodoro.stop();
            addToast("Pomodoro stopped", "info");
          } else {
            addToast("No Pomodoro running", "info");
          }
          break;
        case "pomodoro-skip":
          if (pomodoro.state.running) {
            pomodoro.skip();
            addToast("Skipped to next phase", "info");
          } else {
            addToast("No Pomodoro running", "info");
          }
          break;
        case "kanban":
          setKanbanBoard(buildKanbanBoard(allNotes));
          setKanbanColumn(0);
          setKanbanRow(0);
          setMode("kanban");
          break;
        case "delete-chat":
          if (currentConversationId) {
            deleteConversation(absVaultPath, currentConversationId);
            switchConversation(null, []);
            addToast("Conversation deleted", "info");
          } else {
            addToast("No saved conversation to delete", "info");
          }
          break;
        case "toggle-pin":
          togglePinForNote();
          break;
        case "outline":
          setOutlineSelectedIndex(0);
          setMode("outline");
          break;
        case "help":
          setPrevMode(mode);
          setHelpScrollOffset(0);
          setMode("help");
          break;
      }
    },
    [activeNote, vault, mode, allNotes, onEditFile, openFuzzyFinder, openDailyNote, openBacklinks, openTagBrowser, openLinkSelector, openBookmarks, toggleBookmarkForNote, togglePinForNote, refreshVault, openNote, addToast, openAIChat, openAISummary, openAISuggestions, requireAI, buildIndex, showSimilarNotes, pomodoro, currentConversationId, absVaultPath, openReview, undoApplied, switchConversation, splitNote, closePane],
  );

  // ─── Input handler ───
  useInput((input, key) => {
    // ━━━ WINDOW COMMANDS (Ctrl+W, then a key) ━━━
    if (windowPending) {
      setWindowPending(false);
      if (!key.escape) handleWindowKey(input);
      return;
    }
    const editorIdle =
      mode === "edit" && editorState?.vimMode === "normal" && !editorState.pendingOp && editorCommandLine === null && !editorFindCharDir;
    if (key.ctrl && input === "w" && (["browse", "view", "ai-chat"].includes(mode) || editorIdle) && !viewSearchActive) {
      setWindowPending(true);
      return;
    }

    // ━━━ HELP MODE ━━━
    if (mode === "help") {
      if (key.escape || input === "?") {
        setMode(prevMode);
        return;
      }
      if (key.downArrow || input === "j") {
        setHelpScrollOffset((o) => o + 1);
        return;
      }
      if (key.upArrow || input === "k") {
        setHelpScrollOffset((o) => Math.max(o - 1, 0));
        return;
      }
      if (key.pageDown) {
        setHelpScrollOffset((o) => o + mainHeight - 6);
        return;
      }
      if (key.pageUp) {
        setHelpScrollOffset((o) => Math.max(o - (mainHeight - 6), 0));
        return;
      }
      if (input === "g") {
        setHelpScrollOffset(0);
        return;
      }
      if (input === "G") {
        setHelpScrollOffset(99999);
        return;
      }
      if (input === "q") {
        exit();
        return;
      }
      return;
    }

    // ━━━ CONFIRM MODE ━━━
    if (mode === "confirm") {
      if (input === "y" || input === "Y") {
        if (activeNote) {
          try {
            deleteNote(absVaultPath, activeNote.path);
            addToast(`Moved "${activeNote.name}" to .trash`, "success");
            refreshVault();
            if (split && split.note.path !== activeNote.path) {
              activateOtherNote(false);
              return;
            }
            setSplit(null);
            setActiveNote(null);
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
          if (inputAction === "capture") {
            captureToInbox(absVaultPath, inputValue.trim());
            addToast("Captured to Inbox", "success");
            setMode(activeNote ? "view" : "browse");
            refreshVault();
            return;
          }
          if (inputAction === "ai-generate") {
            const config = requireAI();
            if (config) {
              addToast("Generating note...", "info");
              const prompt = inputValue.trim();
              setMode(activeNote ? "view" : "browse");
              generateNote(config, prompt, allNotes.slice(0, 3))
                .then((content) => {
                  const noteName = prompt.replace(/[^a-zA-Z0-9 _-]/g, "").slice(0, 80) || "AI Generated";
                  const filePath = createNote(absVaultPath, noteName, content);
                  refreshVault();
                  const relPath = path.relative(absVaultPath, filePath);
                  openNote({
                    path: filePath,
                    relativePath: relPath,
                    name: path.basename(noteName, ".md"),
                  });
                  addToast(`Generated "${noteName}"`, "success");
                })
                .catch((err: Error) => {
                  addToast(`Generate failed: ${err.message}`, "error");
                });
            }
            return;
          }
          if (inputAction === "new-note") {
            // Check for available templates
            const templates = listTemplates(absVaultPath);
            if (templates.length > 0) {
              // Show template picker
              setAvailableTemplates(templates);
              setTemplateSelectedIndex(0);
              setPendingNoteName(inputValue.trim());
              setMode("template-pick");
              return;
            }
            // No templates — create blank note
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
            const { newPath, updated } = renameNoteWithLinks(allNotes, activeNote, inputValue.trim());
            const relPath = path.relative(absVaultPath, newPath);
            renameInConfig(absVaultPath, activeNote.relativePath, relPath);
            const config = readConfig(absVaultPath);
            setBookmarkedPaths(new Set(config.bookmarks));
            setPinnedPaths(new Set(config.pinnedNotes));
            setSplit((prev) =>
              prev?.note.path === activeNote.path
                ? { ...prev, note: loadNote({ path: newPath, relativePath: relPath, name: inputValue.trim() }) }
                : prev,
            );
            refreshVault();
            openNote({
              path: newPath,
              relativePath: relPath,
              name: inputValue.trim(),
            });
            addToast(
              `Renamed to "${inputValue.trim()}"${updated.length ? ` and updated links in ${updated.length} note${updated.length === 1 ? "" : "s"}` : ""}`,
              "success",
            );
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
        } else if (searchMode === "content") {
          const result = contentResults[searchSelectedIndex];
          if (result) openNote(result.note);
        } else {
          // semantic mode
          const result = semanticResults[searchSelectedIndex];
          if (result) openNote(result.note);
        }
        return;
      }
      // Ctrl+S cycles name → content → semantic search
      if (key.ctrl && input === "s") {
        const nextMode = searchMode === "name" ? "content" : searchMode === "content" ? "semantic" : "name";
        setSearchMode(nextMode);
        if (nextMode === "content" && searchQuery) {
          const idx = getVaultIndex();
          setContentResults(idx.searchContent(searchQuery));
        } else if (nextMode === "semantic" && searchQuery) {
          if (!embeddingIndexBuilt) {
            addToast("Build embedding index first (Ctrl+E)", "info");
            setSearchMode("name");
            return;
          }
          runSemanticSearch(searchQuery);
        } else if (searchQuery) {
          setSearchResults(fuzzySearch(searchQuery, allNotes, (n) => n.name));
        }
        setSearchSelectedIndex(0);
        return;
      }
      if (key.downArrow) {
        const max = searchMode === "name" ? searchResults.length : searchMode === "content" ? contentResults.length : semanticResults.length;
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
        } else if (searchMode === "content") {
          setContentResults(q ? getVaultIndex().searchContent(q) : []);
        } else {
          // Semantic search is debounced
          if (q) debouncedSemanticSearch(q);
          else setSemanticResults([]);
        }
        setSearchSelectedIndex(0);
        return;
      }
      if (input && !key.ctrl && !key.meta) {
        const q = searchQuery + input;
        setSearchQuery(q);
        if (searchMode === "name") {
          setSearchResults(fuzzySearch(q, allNotes, (n) => n.name));
        } else if (searchMode === "content") {
          setContentResults(getVaultIndex().searchContent(q));
        } else {
          // Semantic search — debounced to avoid API call per keystroke
          debouncedSemanticSearch(q);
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

    // ━━━ TEMPLATE PICKER ━━━
    if (mode === "template-pick") {
      if (key.escape) {
        // Escape = create blank note (no template)
        try {
          const filePath = createNote(absVaultPath, pendingNoteName);
          refreshVault();
          const relPath = path.relative(absVaultPath, filePath);
          openNote({
            path: filePath,
            relativePath: relPath,
            name: path.basename(pendingNoteName, ".md"),
          });
          addToast(`Created "${pendingNoteName}"`, "success");
        } catch (err) {
          addToast(`Error: ${(err as Error).message}`, "error");
          setMode("browse");
        }
        return;
      }
      if (key.downArrow || input === "j") {
        // +1 because index 0 = "(Blank note)"
        setTemplateSelectedIndex((i) => Math.min(i + 1, availableTemplates.length));
        return;
      }
      if (key.upArrow || input === "k") {
        setTemplateSelectedIndex((i) => Math.max(i - 1, 0));
        return;
      }
      if (key.return) {
        try {
          let content: string | undefined;
          if (templateSelectedIndex > 0) {
            // A template was selected (index 0 = blank)
            const template = availableTemplates[templateSelectedIndex - 1]!;
            const raw = readTemplate(template.path);
            content = applyTemplateVariables(raw, path.basename(pendingNoteName, ".md"));
          }
          const filePath = createNote(absVaultPath, pendingNoteName, content);
          refreshVault();
          const relPath = path.relative(absVaultPath, filePath);
          openNote({
            path: filePath,
            relativePath: relPath,
            name: path.basename(pendingNoteName, ".md"),
          });
          const label = templateSelectedIndex > 0
            ? `Created "${pendingNoteName}" from template "${availableTemplates[templateSelectedIndex - 1]!.name}"`
            : `Created "${pendingNoteName}"`;
          addToast(label, "success");
        } catch (err) {
          addToast(`Error: ${(err as Error).message}`, "error");
          setMode("browse");
        }
        return;
      }
      return;
    }

    // ━━━ AI CHAT MODE ━━━
    if (mode === "ai-chat") {
      if (key.escape) {
        if (chatAbortRef.current) chatAbortRef.current.abort();
        else {
          setChatOpen(false);
          setMode(noteMode);
        }
        return;
      }
      if (key.tab) {
        openReview();
        return;
      }
      if (chatStreaming && key.ctrl && (input === "n" || input === "h" || input === "t")) {
        addToast("Press Esc to stop the reply first", "info");
        return;
      }
      // Ctrl+N = new conversation
      if (key.ctrl && input === "n") {
        switchConversation(null, []);
        addToast("New conversation", "info");
        return;
      }
      // Ctrl+H = cycle through previous conversations
      if (key.ctrl && input === "h") {
        const history = loadChatHistory(absVaultPath);
        setChatHistoryList(history);
        if (history.length === 0) {
          addToast("No chat history", "info");
          return;
        }
        // Find current index and go to next
        const currentIdx = currentConversationId
          ? history.findIndex((c) => c.id === currentConversationId)
          : -1;
        const nextIdx = (currentIdx + 1) % history.length;
        const conv = history[nextIdx]!;
        switchConversation(conv.id, conv.messages);
        addToast(`Loaded: ${conv.title}`, "info");
        return;
      }
      // Ctrl+T = delete current conversation
      if (key.ctrl && input === "t") {
        if (currentConversationId) {
          deleteConversation(absVaultPath, currentConversationId);
          switchConversation(null, []);
          addToast("Conversation deleted", "info");
        } else {
          addToast("No saved conversation to delete", "info");
        }
        return;
      }
      // Ctrl+U = scroll up half page
      if (key.ctrl && input === "u") {
        const halfPage = Math.max(1, Math.floor((mainHeight - 5) / 2));
        setChatScrollOffset((v) => {
          const current = v ?? Number.MAX_SAFE_INTEGER;
          return Math.max(0, current - halfPage);
        });
        return;
      }
      // Ctrl+D = scroll down half page (null = auto-scroll to bottom)
      if (key.ctrl && input === "d") {
        const halfPage = Math.max(1, Math.floor((mainHeight - 5) / 2));
        setChatScrollOffset((v) => {
          if (v === null) return null; // already at bottom
          return v + halfPage; // component will clamp to max
        });
        return;
      }
      // Ctrl+E or End = snap to bottom (resume auto-scroll)
      if (key.ctrl && input === "e") {
        setChatScrollOffset(null);
        return;
      }
      if (key.return && !chatStreaming) {
        sendChatMessage();
        setChatScrollOffset(null); // snap to bottom on send
        return;
      }
      if (key.backspace || key.delete) {
        setChatInput((v) => v.slice(0, -1));
        return;
      }
      if (input && !key.ctrl && !key.meta) {
        setChatInput((v) => v + input);
        return;
      }
      return;
    }

    // ━━━ AI CHANGE REVIEW ━━━
    if (mode === "ai-review") {
      const selected = pendingChanges[reviewIndex];
      const page = reviewPageSize(mainHeight);
      const select = (index: number) => {
        setReviewIndex(Math.max(0, Math.min(index, pendingChanges.length - 1)));
        setReviewScroll(0);
      };
      const scroll = (by: number) => {
        if (!selected) return;
        const max = Math.max(0, reviewRows(selected, reviewDiffWidth(contentWidth)).length - page);
        setReviewScroll((v) => Math.max(0, Math.min(v + by, max)));
      };
      if (key.escape || key.tab) setMode("ai-chat");
      else if (input === "j" || key.downArrow) select(reviewIndex + 1);
      else if (input === "k" || key.upArrow) select(reviewIndex - 1);
      else if (input === "J") scroll(1);
      else if (input === "K") scroll(-1);
      else if (key.ctrl && input === "d") scroll(Math.ceil(page / 2));
      else if (key.ctrl && input === "u") scroll(-Math.ceil(page / 2));
      else if (input === " " && selected) {
        setReviewExcluded((prev) => {
          const next = new Set(prev);
          if (!next.delete(selected.path)) next.add(selected.path);
          return next;
        });
      } else if (["a", "x", "X", "u"].includes(input) && chatStreaming) {
        addToast("Wait for the reply to finish, or stop it with Esc in chat", "info");
      } else if (input === "a") applyReviewed();
      else if (input === "x" && selected) {
        updatePending(pendingChanges.filter((c) => c !== selected), `The user rejected your proposed change to ${selected.path}.`);
      } else if (input === "X" && pendingChanges.length > 0) {
        updatePending([], "The user rejected all of your remaining proposed changes.");
        addToast("Discarded all proposed changes", "info");
      } else if (input === "u") undoApplied();
      return;
    }

    // ━━━ AI SUMMARY MODE ━━━
    if (mode === "ai-summary") {
      if (key.escape) {
        setMode(activeNote ? "view" : "browse");
        return;
      }
      if (input === "j" || key.downArrow) {
        setSummaryScrollOffset((v) => v + 1);
        return;
      }
      if (input === "k" || key.upArrow) {
        setSummaryScrollOffset((v) => Math.max(0, v - 1));
        return;
      }
      if (input === "g") {
        setSummaryScrollOffset(0);
        return;
      }
      if (input === "G") {
        setSummaryScrollOffset(Number.MAX_SAFE_INTEGER);
        return;
      }
      return;
    }

    // ━━━ AI SUGGESTIONS MODE ━━━
    if (mode === "ai-suggestions") {
      if (key.escape) {
        setMode(activeNote ? "view" : "browse");
        return;
      }
      if (key.downArrow || input === "j") {
        const totalItems = suggestedTags.length + suggestedLinks.length;
        setSuggestionsSelectedIndex((i) => Math.min(i + 1, totalItems - 1));
        return;
      }
      if (key.upArrow || input === "k") {
        setSuggestionsSelectedIndex((i) => Math.max(i - 1, 0));
        return;
      }
      if (input === "a" && activeNote?.content) {
        // Accept the selected suggestion — write to disk
        const tagCount = suggestedTags.length;
        const notePath = path.join(absVaultPath, activeNote.relativePath);
        if (suggestionsSelectedIndex < tagCount) {
          // Accept tag — add to note frontmatter
          const tag = suggestedTags[suggestionsSelectedIndex]!;
          try {
            const added = addTagToFrontmatter(notePath, tag);
            if (added) {
              addToast(`Added tag #${tag} to frontmatter`, "success");
            } else {
              addToast(`Tag #${tag} already exists`, "info");
            }
          } catch (err) {
            addToast(`Failed to add tag: ${(err as Error).message}`, "error");
          }
          setSuggestedTags((prev) => prev.filter((_, i) => i !== suggestionsSelectedIndex));
        } else {
          // Accept link — append [[link]] to note
          const link = suggestedLinks[suggestionsSelectedIndex - tagCount];
          if (link) {
            try {
              appendLinkToNote(notePath, link.target);
              addToast(`Added [[${link.target}]] to note`, "success");
            } catch (err) {
              addToast(`Failed to add link: ${(err as Error).message}`, "error");
            }
            setSuggestedLinks((prev) => prev.filter((_, i) => i !== suggestionsSelectedIndex - tagCount));
          }
        }
        // Reload the note content after modification
        const reloaded = loadNote(activeNote);
        setActiveNote(reloaded);
        setSuggestionsSelectedIndex((i) => Math.max(i - 1, 0));
        return;
      }
      return;
    }

    // ━━━ BOOKMARKS MODE ━━━
    if (mode === "bookmarks") {
      if (key.escape) {
        setMode(activeNote ? "view" : "browse");
        return;
      }
      if (key.downArrow || input === "j") {
        setBookmarkSelectedIndex((i) => Math.min(i + 1, bookmarkNotes.length - 1));
        return;
      }
      if (key.upArrow || input === "k") {
        setBookmarkSelectedIndex((i) => Math.max(i - 1, 0));
        return;
      }
      if (key.return) {
        const note = bookmarkNotes[bookmarkSelectedIndex];
        if (note) openNote(note);
        return;
      }
      // B = remove bookmark
      if (input === "B") {
        const note = bookmarkNotes[bookmarkSelectedIndex];
        if (note) {
          toggleBookmark(absVaultPath, note.relativePath);
          addToast(`Removed bookmark "${note.name}"`, "info");
          // Refresh the bookmarks list
          openBookmarks();
        }
        return;
      }
      // Shift+J / Shift+K = reorder bookmarks
      if (input === "J") {
        const note = bookmarkNotes[bookmarkSelectedIndex];
        if (note) {
          reorderBookmark(absVaultPath, note.relativePath, "down");
          openBookmarks();
          setBookmarkSelectedIndex((i) => Math.min(i + 1, bookmarkNotes.length - 1));
        }
        return;
      }
      if (input === "K") {
        const note = bookmarkNotes[bookmarkSelectedIndex];
        if (note) {
          reorderBookmark(absVaultPath, note.relativePath, "up");
          openBookmarks();
          setBookmarkSelectedIndex((i) => Math.max(i - 1, 0));
        }
        return;
      }
      return;
    }

    // ━━━ KANBAN MODE ━━━
    if (mode === "kanban") {
      if (key.escape) {
        setMode(activeNote ? "view" : "browse");
        return;
      }
      // Column navigation: h/l
      if (input === "h" || key.leftArrow) {
        setKanbanColumn((c) => Math.max(c - 1, 0));
        setKanbanRow(0);
        return;
      }
      if (input === "l" || key.rightArrow) {
        setKanbanColumn((c) => Math.min(c + 1, 2));
        setKanbanRow(0);
        return;
      }
      // Task navigation: j/k
      if (input === "j" || key.downArrow) {
        const tasks = getColumnTasks(kanbanBoard, kanbanColumn);
        setKanbanRow((r) => Math.min(r + 1, tasks.length - 1));
        return;
      }
      if (input === "k" || key.upArrow) {
        setKanbanRow((r) => Math.max(r - 1, 0));
        return;
      }
      // Toggle task status: Enter
      if (key.return) {
        const tasks = getColumnTasks(kanbanBoard, kanbanColumn);
        const task = tasks[kanbanRow];
        if (task) {
          try {
            const newStatus = toggleTaskStatus(task);
            addToast(`Task ${newStatus === "done" ? "completed" : newStatus === "in-progress" ? "in progress" : "reopened"}`, "success");
          } catch (err) {
            addToast((err as Error).message, "warning");
          }
          // Rebuild board
          setKanbanBoard(buildKanbanBoard(allNotes.map((n) => loadNote(n))));
          setKanbanRow(0);
        }
        return;
      }
      // Open source note: o
      if (input === "o") {
        const tasks = getColumnTasks(kanbanBoard, kanbanColumn);
        const task = tasks[kanbanRow];
        if (task) {
          const note = allNotes.find((n) => n.path === task.notePath);
          if (note) openNote(note);
        }
        return;
      }
      return;
    }

    // ━━━ GRAPH VIEW ━━━
    if (mode === "graph") {
      if (key.escape) {
        setMode(activeNote ? "view" : "browse");
        return;
      }
      const graphNodes = currentGraph?.nodes ?? [];
      if (key.downArrow || input === "j") {
        setGraphSelectedNode((i) => Math.min(i + 1, Math.max(0, graphNodes.length - 1)));
        return;
      }
      if (key.upArrow || input === "k") {
        setGraphSelectedNode((i) => Math.max(i - 1, 0));
        return;
      }
      if (key.return) {
        const node = graphNodes[graphSelectedNode];
        if (node) openNote(node.note);
        return;
      }
      if (input === "f") {
        // Focus: switch to local graph for selected node
        const selected = graphNodes[graphSelectedNode];
        if (selected) {
          setGraphLocalNote(selected.name);
          setGraphSelectedNode(0);
        }
        return;
      }
      if (input === "l") {
        // Toggle local/global graph
        if (graphLocalNote) {
          setGraphLocalNote(null);
          setGraphSelectedNode(0);
          addToast("Global graph", "info");
        } else if (activeNote) {
          setGraphLocalNote(activeNote.name);
          setGraphSelectedNode(0);
          addToast(`Local graph: ${activeNote.name}`, "info");
        }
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
    if (input === "?" && !key.ctrl && !key.meta && mode !== "edit") {
      setPrevMode(mode);
      setHelpScrollOffset(0);
      setMode("help");
      return;
    }
    if (input === "q" && !key.ctrl && mode !== "edit") {
      exit();
      return;
    }
    if (((input === "/" && mode !== "view") || (key.ctrl && input === "p")) && mode !== "edit") {
      openFuzzyFinder();
      return;
    }
    if (key.ctrl && input === "k") {
      openCommandPalette();
      return;
    }
    if (key.ctrl && input === "g") {
      setGraphSelectedNode(0);
      // Local graph from view mode (note is open), global otherwise
      if (activeNote && (mode === "view" || mode === "browse")) {
        setGraphLocalNote(activeNote.name);
      } else {
        setGraphLocalNote(null);
      }
      setMode("graph");
      return;
    }
    if (key.ctrl && input === "r" && mode !== "edit") {
      refreshVault();
      addToast("Vault refreshed", "success");
      return;
    }
    // AI shortcuts
    if (key.ctrl && input === "y") {
      openAIChat();
      return;
    }
    if (key.ctrl && input === "e") {
      buildIndex();
      return;
    }
    if (key.ctrl && input === "n") {
      showSimilarNotes();
      return;
    }
    // Kanban board: Ctrl+B
    if (key.ctrl && input === "b") {
      setKanbanBoard(buildKanbanBoard(allNotes));
      setKanbanColumn(0);
      setKanbanRow(0);
      setMode("kanban");
      return;
    }
    // Quick capture: Ctrl+X
    if (key.ctrl && input === "x") {
      setInputLabel("Quick capture");
      setInputValue("");
      setInputAction("capture");
      setMode("input");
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
      if (input === "n" && !key.ctrl) {
        executeCommand("new-note");
        return;
      }
      if (input === "m") {
        openBookmarks();
        return;
      }
      if (input === "p") {
        setShowPreview((v) => !v);
        return;
      }
    }

    // ━━━ EDIT MODE ━━━
    if (mode === "edit") {
      if (!editorState || !activeNote) return;
      const es = editorState;
      const effectiveCount = Math.max(1, es.count);

      // Save the buffer. On an outside change, stay in the editor and say so.
      const save = (force = false): boolean => {
        try {
          const result = saveEditorFile(es, activeNote.path, editorBaselineRef.current, force);
          if (result.status === "conflict") {
            setEditorState({ ...es, statusMsg: "File changed on disk! :w! overwrites it, :e! reloads it" });
            return false;
          }
          editorBaselineRef.current = result.baseline;
          setActiveNote(loadNote(activeNote));
          setEditorState({ ...es, dirty: false, statusMsg: "Saved" });
          return true;
        } catch (err) {
          setEditorState({ ...es, statusMsg: `Save failed: ${(err as Error).message}` });
          return false;
        }
      };

      // ── f/F pending: next char is the target ──
      if (editorFindCharDir) {
        if (input && !key.ctrl && !key.meta) {
          const finder = editorFindCharDir === "f" ? findCharForward : findCharBackward;
          const target = finder(es.lines, es.cursor, input);
          if (target) {
            if (es.pendingOp === "d") {
              const end = editorFindCharDir === "f" ? { line: target.line, col: target.col + 1 } : target;
              setEditorState(deleteToPosition(pushUndo(es), end));
            } else if (es.pendingOp === "c") {
              const end = editorFindCharDir === "f" ? { line: target.line, col: target.col + 1 } : target;
              setEditorState(changeToPosition(pushUndo(es), end));
            } else {
              setEditorState({ ...es, cursor: target, pendingOp: null, count: 0 });
            }
          }
          setEditorFindCharDir(null);
          return;
        }
        setEditorFindCharDir(null);
        return;
      }

      // ── Ctrl+S: save (all modes) ──
      if (key.ctrl && input === "s") {
        if (es.dirty) save();
        return;
      }

      // ════════════════ COMMAND LINE MODE (:) ════════════════
      if (editorCommandLine !== null) {
        if (key.escape) {
          setEditorCommandLine(null);
          return;
        }
        if (key.backspace || key.delete) {
          if (editorCommandLine.length === 0) {
            setEditorCommandLine(null);
          } else {
            setEditorCommandLine((c) => (c ?? "").slice(0, -1));
          }
          return;
        }
        if (key.return) {
          const cmd = editorCommandLine.trim();
          setEditorCommandLine(null);
          // Parse and execute command
          if (cmd === "w") {
            save();
          } else if (cmd === "q") {
            if (es.dirty) {
              setEditorState({ ...es, statusMsg: "No write since last change (use :q! to force)" });
            } else {
              setEditorState(null);
              setMode("view");
            }
          } else if (cmd === "q!") {
            setEditorState(null);
            setMode("view");
          } else if (cmd === "wq" || cmd === "x") {
            if (es.dirty && !save()) return;
            setEditorState(null);
            setMode("view");
            addToast("Saved", "success");
          } else if (cmd === "w!") {
            save(true);
          } else if (cmd === "e!") {
            try {
              const { state, baseline } = openEditorFile(activeNote.path);
              editorBaselineRef.current = baseline;
              setEditorState({ ...state, statusMsg: "Reloaded from disk" });
            } catch (err) {
              setEditorState({ ...es, statusMsg: `Reload failed: ${(err as Error).message}` });
            }
          } else if (/^\d+$/.test(cmd)) {
            // :<number> = go to line
            const targetLine = Math.min(parseInt(cmd, 10) - 1, es.lines.length - 1);
            setEditorState({ ...es, cursor: { line: Math.max(0, targetLine), col: 0 }, statusMsg: "" });
          } else {
            setEditorState({ ...es, statusMsg: `Unknown command: ${cmd}` });
          }
          return;
        }
        if (input && !key.ctrl && !key.meta) {
          setEditorCommandLine((c) => (c ?? "") + input);
          return;
        }
        return;
      }

      // ════════════════ INSERT MODE ════════════════
      if (es.vimMode === "insert") {
        if (key.escape) {
          // Finalize lastCommand with accumulated insert text
          const accum = editorInsertAccum.current;
          if (accum && es.lastCommand) {
            setEditorState(enterNormalMode({ ...es, lastCommand: { ...es.lastCommand, insertedText: accum } }));
          } else {
            setEditorState(enterNormalMode(es));
          }
          editorInsertAccum.current = "";
          return;
        }
        // Arrow keys work in insert mode
        if (key.upArrow) { setEditorState(moveCursor(es, "up")); return; }
        if (key.downArrow) { setEditorState(moveCursor(es, "down")); return; }
        if (key.leftArrow) { setEditorState(moveCursor(es, "left")); return; }
        if (key.rightArrow) { setEditorState(moveCursor(es, "right")); return; }
        // Backspace
        if (key.backspace || key.delete) { setEditorState(deleteBack(es)); return; }
        // Ctrl+D forward delete
        if (key.ctrl && input === "d") { setEditorState(deleteForward(es)); return; }
        // Enter
        if (key.return) {
          editorInsertAccum.current += "\n";
          setEditorState(insertNewline(es));
          return;
        }
        // Tab — 2 spaces
        if (key.tab) {
          editorInsertAccum.current += "  ";
          setEditorState(insertChar(es, "  "));
          return;
        }
        // Ctrl+W — delete word back
        if (key.ctrl && input === "w") {
          const target = findPrevWordStart(es.lines, es.cursor);
          setEditorState(deleteToPosition(es, target));
          return;
        }
        // Regular input
        if (input && !key.ctrl && !key.meta) {
          editorInsertAccum.current += input;
          setEditorState(insertChar(es, input));
          return;
        }
        return;
      }

      // ════════════════ VISUAL MODE ════════════════
      if (es.vimMode === "visual") {
        if (key.escape) { setEditorState(enterNormalMode(es)); return; }
        // Motions move cursor, extending selection
        if (input === "j" || key.downArrow) { setEditorState(moveCursor(es, "down")); return; }
        if (input === "k" || key.upArrow) { setEditorState(moveCursor(es, "up")); return; }
        if (input === "h" || key.leftArrow) { setEditorState(moveCursor(es, "left")); return; }
        if (input === "l" || key.rightArrow) { setEditorState(moveCursor(es, "right")); return; }
        if (input === "w") { setEditorState({ ...es, cursor: findNextWordStart(es.lines, es.cursor) }); return; }
        if (input === "b") { setEditorState({ ...es, cursor: findPrevWordStart(es.lines, es.cursor) }); return; }
        if (input === "e") { setEditorState({ ...es, cursor: findWordEnd(es.lines, es.cursor) }); return; }
        if (input === "0") { setEditorState(moveCursor(es, "home")); return; }
        if (input === "$") { setEditorState(moveCursor(es, "end")); return; }
        if (input === "g") {
          setEditorState({ ...es, cursor: { line: 0, col: 0 } });
          return;
        }
        if (input === "G") {
          const lastLine = es.lines.length - 1;
          setEditorState({ ...es, cursor: { line: lastLine, col: 0 } });
          return;
        }
        // Operations on selection
        if (input === "d" || input === "x") { setEditorState(deleteVisualSelection(pushUndo(es))); return; }
        if (input === "c") { setEditorState(changeVisualSelection(pushUndo(es))); return; }
        if (input === "y") { setEditorState(yankVisualSelection(es)); return; } // yank doesn't mutate
        return;
      }

      // ════════════════ NORMAL MODE ════════════════

      // Escape: save and exit edit mode entirely
      if (key.escape) {
        if (es.pendingOp) {
          // Cancel pending operator
          setEditorState({ ...es, pendingOp: null, count: 0, statusMsg: "" });
          return;
        }
        if (es.dirty) {
          if (!save()) return;
          addToast("Saved", "success");
        }
        setEditorState(null);
        setMode("view");
        return;
      }

      // ── Count prefix (1-9 start, 0-9 continue) ──
      if (es.count > 0 && input && /^[0-9]$/.test(input)) {
        setEditorState({ ...es, count: es.count * 10 + parseInt(input, 10) });
        return;
      }
      if (input && /^[1-9]$/.test(input) && !es.pendingOp) {
        setEditorState({ ...es, count: parseInt(input, 10) });
        return;
      }

      // ── Operator pending: d, c, y, r ──
      if (es.pendingOp) {
        const op = es.pendingOp;

        // r<char> — replace single character
        if (op === "r") {
          if (input && !key.ctrl && !key.meta) {
            const line = es.lines[es.cursor.line] ?? "";
            if (es.cursor.col < line.length) {
              const u = pushUndo(es);
              const newLine = line.slice(0, es.cursor.col) + input + line.slice(es.cursor.col + 1);
              const newLines = [...u.lines];
              newLines[es.cursor.line] = newLine;
              setEditorState({ ...u, lines: newLines, dirty: true, pendingOp: null, count: 0, statusMsg: "" });
            } else {
              setEditorState({ ...es, pendingOp: null, count: 0, statusMsg: "" });
            }
          } else {
            setEditorState({ ...es, pendingOp: null, count: 0, statusMsg: "" });
          }
          return;
        }

        // dd, cc, yy — line operations
        if (input === op) {
          if (op === "d") {
            const count = effectiveCount;
            const cmd: RepeatableCommand = { apply: (s) => deleteLines(pushUndo(s), count) };
            setEditorState({ ...deleteLines(pushUndo(es), count), lastCommand: cmd });
            return;
          }
          if (op === "y") { setEditorState(yankLines(es, effectiveCount)); return; } // yank doesn't mutate
          if (op === "c") {
            editorInsertAccum.current = "";
            const cmd: RepeatableCommand = { apply: (s) => changeLine(pushUndo(s)) };
            setEditorState({ ...changeLine(pushUndo(es)), lastCommand: cmd });
            return;
          }
        }
        // Motions after operator
        if (input === "w") {
          let target = es.cursor;
          const count = effectiveCount;
          for (let i = 0; i < count; i++) target = findNextWordStart(es.lines, target);
          if (op === "d") {
            const cmd: RepeatableCommand = { apply: (s) => {
              let t = s.cursor;
              for (let i = 0; i < count; i++) t = findNextWordStart(s.lines, t);
              return deleteToPosition(pushUndo(s), t);
            }};
            setEditorState({ ...deleteToPosition(pushUndo(es), target), lastCommand: cmd });
            return;
          }
          if (op === "c") {
            editorInsertAccum.current = "";
            const cmd: RepeatableCommand = { apply: (s) => {
              let t = s.cursor;
              for (let i = 0; i < count; i++) t = findNextWordStart(s.lines, t);
              return changeToPosition(pushUndo(s), t);
            }};
            setEditorState({ ...changeToPosition(pushUndo(es), target), lastCommand: cmd });
            return;
          }
          if (op === "y") {
            // yank range — no mutation
            const line = es.lines[es.cursor.line] ?? "";
            const yanked = line.slice(es.cursor.col, target.col);
            setEditorState({ ...es, register: [yanked], pendingOp: null, count: 0, statusMsg: "yanked" });
            return;
          }
        }
        if (input === "e") {
          let target = es.cursor;
          for (let i = 0; i < effectiveCount; i++) target = findWordEnd(es.lines, target);
          const end = { line: target.line, col: target.col + 1 };
          if (op === "d") { setEditorState(deleteToPosition(pushUndo(es), end)); return; }
          if (op === "c") { setEditorState(changeToPosition(pushUndo(es), end)); return; }
        }
        if (input === "b") {
          let target = es.cursor;
          for (let i = 0; i < effectiveCount; i++) target = findPrevWordStart(es.lines, target);
          if (op === "d") { setEditorState(deleteToPosition(pushUndo(es), target)); return; }
          if (op === "c") { setEditorState(changeToPosition(pushUndo(es), target)); return; }
        }
        if (input === "$") {
          if (op === "d") { setEditorState(deleteToEndOfLine(pushUndo(es))); return; }
          if (op === "c") { setEditorState(changeToEndOfLine(pushUndo(es))); return; }
        }
        if (input === "0") {
          if (op === "d") { setEditorState(deleteToStartOfLine(pushUndo(es))); return; }
          if (op === "c") {
            const deleted = deleteToStartOfLine(pushUndo(es));
            setEditorState({ ...deleted, vimMode: "insert" });
            return;
          }
        }
        if (input === "f" || input === "F") {
          setEditorFindCharDir(input);
          return;
        }
        if (input === "g" || input === "G") {
          // dg/dG — not standard, cancel
          setEditorState({ ...es, pendingOp: null, count: 0 });
          return;
        }
        // Cancel on unrecognized
        if (key.escape || input) {
          setEditorState({ ...es, pendingOp: null, count: 0, statusMsg: "" });
          return;
        }
        return;
      }

      // ── Mode transitions ──
      if (input === "i") { setEditorState(enterInsertMode(pushUndo(es))); return; }
      if (input === "a") { setEditorState(enterInsertAfter(pushUndo(es))); return; }
      if (input === "A") { setEditorState(enterInsertAtLineEnd(pushUndo(es))); return; }
      if (input === "I") { setEditorState(enterInsertAtLineStart(pushUndo(es))); return; }
      if (input === "v") { setEditorState(enterVisualMode(es)); return; }

      // ── Basic motions ──
      if (input === "h" || key.leftArrow) {
        let s = es;
        for (let i = 0; i < effectiveCount; i++) s = moveCursor(s, "left");
        setEditorState({ ...s, count: 0 });
        return;
      }
      if (input === "l" || key.rightArrow) {
        let s = es;
        for (let i = 0; i < effectiveCount; i++) s = moveCursor(s, "right");
        setEditorState({ ...s, count: 0 });
        return;
      }
      if (input === "j" || key.downArrow) {
        let s = es;
        for (let i = 0; i < effectiveCount; i++) s = moveCursor(s, "down");
        setEditorState({ ...s, count: 0 });
        return;
      }
      if (input === "k" || key.upArrow) {
        let s = es;
        for (let i = 0; i < effectiveCount; i++) s = moveCursor(s, "up");
        setEditorState({ ...s, count: 0 });
        return;
      }

      // ── Word motions ──
      if (input === "w") {
        let pos = es.cursor;
        for (let i = 0; i < effectiveCount; i++) pos = findNextWordStart(es.lines, pos);
        setEditorState({ ...es, cursor: pos, count: 0 });
        return;
      }
      if (input === "b") {
        let pos = es.cursor;
        for (let i = 0; i < effectiveCount; i++) pos = findPrevWordStart(es.lines, pos);
        setEditorState({ ...es, cursor: pos, count: 0 });
        return;
      }
      if (input === "e") {
        let pos = es.cursor;
        for (let i = 0; i < effectiveCount; i++) pos = findWordEnd(es.lines, pos);
        setEditorState({ ...es, cursor: pos, count: 0 });
        return;
      }

      // ── Line motions ──
      if (input === "0") { setEditorState(moveCursor(es, "home")); return; }
      if (input === "$") { setEditorState(moveCursor(es, "end")); return; }
      if (input === "^") {
        const line = es.lines[es.cursor.line] ?? "";
        const nb = line.match(/\S/);
        setEditorState({ ...es, cursor: { line: es.cursor.line, col: nb ? nb.index! : 0 } });
        return;
      }

      // ── Document motions ──
      if (input === "g") {
        // gg — go to top (actually we need to wait for second g, use count state)
        setEditorState({ ...es, pendingOp: null, count: 0, cursor: { line: 0, col: 0 }, statusMsg: "" });
        return;
      }
      if (input === "G") {
        const targetLine = es.count > 0 ? Math.min(es.count - 1, es.lines.length - 1) : es.lines.length - 1;
        setEditorState({ ...es, cursor: { line: targetLine, col: 0 }, count: 0, statusMsg: "" });
        return;
      }

      // ── Bracket matching ──
      if (input === "%") {
        const target = findMatchingBracket(es.lines, es.cursor);
        if (target) setEditorState({ ...es, cursor: target });
        return;
      }

      // ── f/F — find char on line ──
      if (input === "f" || input === "F") {
        setEditorFindCharDir(input);
        return;
      }

      // ── Delete / change / yank operators ──
      if (input === "d") { setEditorState({ ...es, pendingOp: "d", statusMsg: "d..." }); return; }
      if (input === "c") { setEditorState({ ...es, pendingOp: "c", statusMsg: "c..." }); return; }
      if (input === "y") { setEditorState({ ...es, pendingOp: "y", statusMsg: "y..." }); return; }

      // ── Single-key operations ──
      if (input === "x") {
        const cmd: RepeatableCommand = { apply: (s) => deleteForward(pushUndo(s)) };
        setEditorState({ ...deleteForward(pushUndo(es)), lastCommand: cmd });
        return;
      }
      if (input === "X") {
        const cmd: RepeatableCommand = { apply: (s) => deleteBack(pushUndo(s)) };
        setEditorState({ ...deleteBack(pushUndo(es)), lastCommand: cmd });
        return;
      }
      // r<char> — replace character under cursor
      if (input === "r" && !key.ctrl) {
        setEditorState({ ...es, pendingOp: "r", statusMsg: "r..." });
        return;
      }

      if (input === "D") {
        const cmd: RepeatableCommand = { apply: (s) => deleteToEndOfLine(pushUndo(s)) };
        setEditorState({ ...deleteToEndOfLine(pushUndo(es)), lastCommand: cmd });
        return;
      }
      if (input === "C") {
        editorInsertAccum.current = "";
        const cmd: RepeatableCommand = { apply: (s) => changeToEndOfLine(pushUndo(s)) };
        setEditorState({ ...changeToEndOfLine(pushUndo(es)), lastCommand: cmd });
        return;
      }
      if (input === "S") {
        editorInsertAccum.current = "";
        const cmd: RepeatableCommand = { apply: (s) => changeLine(pushUndo(s)) };
        setEditorState({ ...changeLine(pushUndo(es)), lastCommand: cmd });
        return;
      }

      // ── Line operations ──
      if (input === "o") {
        editorInsertAccum.current = "";
        const cmd: RepeatableCommand = { apply: (s) => openLineBelow(pushUndo(s)) };
        setEditorState({ ...openLineBelow(pushUndo(es)), lastCommand: cmd });
        return;
      }
      if (input === "O") {
        editorInsertAccum.current = "";
        const cmd: RepeatableCommand = { apply: (s) => openLineAbove(pushUndo(s)) };
        setEditorState({ ...openLineAbove(pushUndo(es)), lastCommand: cmd });
        return;
      }
      if (input === "J") {
        const cmd: RepeatableCommand = { apply: (s) => joinLines(pushUndo(s)) };
        setEditorState({ ...joinLines(pushUndo(es)), lastCommand: cmd });
        return;
      }
      if (input === "p") {
        const cmd: RepeatableCommand = { apply: (s) => pasteBelow(pushUndo(s)) };
        setEditorState({ ...pasteBelow(pushUndo(es)), lastCommand: cmd });
        return;
      }
      if (input === "P") {
        const cmd: RepeatableCommand = { apply: (s) => pasteAbove(pushUndo(s)) };
        setEditorState({ ...pasteAbove(pushUndo(es)), lastCommand: cmd });
        return;
      }

      // ── Undo / Redo ──
      if (input === "u") {
        setEditorState(undo(es));
        return;
      }
      if (key.ctrl && input === "r") {
        setEditorState(redo(es));
        return;
      }

      // ── Dot repeat (.) ──
      if (input === ".") {
        if (es.lastCommand) {
          const cmd = es.lastCommand;
          let result = cmd.apply(es);
          // If the command entered insert mode and there's recorded text, type it
          if (cmd.insertedText && result.vimMode === "insert") {
            for (const ch of cmd.insertedText) {
              if (ch === "\n") {
                result = insertNewline(result);
              } else {
                result = insertChar(result, ch);
              }
            }
            result = enterNormalMode(result);
          }
          // Preserve the lastCommand so . can be repeated again
          result = { ...result, lastCommand: cmd };
          setEditorState(result);
        }
        return;
      }

      // ── Command line (:) ──
      if (input === ":") { setEditorCommandLine(""); return; }

      return;
    }

    // ━━━ VIEW MODE ━━━
    if (mode === "view") {
      // In-note search sub-mode
      if (viewSearchActive) {
        if (key.escape) {
          setViewSearchActive(false);
          setViewSearchQuery("");
          return;
        }
        if (key.return) {
          // Confirm search — stay at current position, exit search
          setViewSearchActive(false);
          return;
        }
        if (key.backspace || key.delete) {
          setViewSearchQuery((q) => q.slice(0, -1));
          setViewSearchMatchIdx(0);
          return;
        }
        // n = next match, N = prev match (when query is non-empty and no input for text)
        if (input === "n" && key.ctrl) {
          // Ctrl+N = next match (since n is a letter that could be typed)
          // Actually in search sub-mode we want typing, so use Enter to confirm then n/N in normal view
          // Let's allow typing and not intercept n/N here
        }
        if (input && !key.ctrl && !key.meta) {
          setViewSearchQuery((q) => q + input);
          setViewSearchMatchIdx(0);
          return;
        }
        return;
      }

      // n/N = cycle through previous search results (when not in search sub-mode)
      if (input === "n" && viewSearchMatches.length > 0) {
        const nextIdx = (viewSearchMatchIdx + 1) % viewSearchMatches.length;
        setViewSearchMatchIdx(nextIdx);
        setNoteScrollOffset(viewSearchMatches[nextIdx]!);
        return;
      }
      if (input === "N" && viewSearchMatches.length > 0) {
        const prevIdx = (viewSearchMatchIdx - 1 + viewSearchMatches.length) % viewSearchMatches.length;
        setViewSearchMatchIdx(prevIdx);
        setNoteScrollOffset(viewSearchMatches[prevIdx]!);
        return;
      }

      if (input === "j" || key.downArrow) {
        scrollNote((o) => o + 1);
        return;
      }
      if (input === "k" || key.upArrow) {
        scrollNote((o) => o - 1);
        return;
      }
      if (key.pageDown) {
        scrollNote((o) => o + panes.active.height - 4);
        return;
      }
      if (key.pageUp) {
        scrollNote((o) => o - (panes.active.height - 4));
        return;
      }
      if (input === "g") {
        setNoteScrollOffset(0);
        return;
      }
      if (input === "G") {
        scrollNote(() => Infinity);
        return;
      }
      // / = start in-note search
      if (input === "/") {
        setViewSearchActive(true);
        setViewSearchQuery("");
        setViewSearchMatchIdx(0);
        return;
      }
      if (input === "h" || key.leftArrow || key.escape) {
        setViewSearchActive(false);
        setViewSearchQuery("");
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
      if (input === "B") {
        toggleBookmarkForNote();
        return;
      }
      if (input === "P") {
        togglePinForNote();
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
      // Inline edit mode (vi-like)
      if (input === "i" && activeNote?.content != null) {
        try {
          const { state, baseline } = openEditorFile(activeNote.path);
          editorBaselineRef.current = baseline;
          setEditorState(state);
          setMode("edit");
        } catch (err) {
          addToast(`Cannot edit: ${(err as Error).message}`, "error");
        }
        return;
      }
      // AI in view mode
      if (input === "s") {
        openAISummary();
        return;
      }
      if (input === "S") {
        openAISuggestions();
        return;
      }
      // Outline/TOC panel
      if (input === "O") {
        setOutlineSelectedIndex(0);
        setMode("outline");
        return;
      }
    }

    // ━━━ OUTLINE MODE ━━━
    if (mode === "outline") {
      if (key.escape || input === "O") {
        setMode("view");
        return;
      }
      if (input === "j" || key.downArrow) {
        setOutlineSelectedIndex((i) => Math.min(i + 1, outlineHeadings.length - 1));
        return;
      }
      if (input === "k" || key.upArrow) {
        setOutlineSelectedIndex((i) => Math.max(i - 1, 0));
        return;
      }
      if (input === "g") {
        setOutlineSelectedIndex(0);
        return;
      }
      if (input === "G") {
        setOutlineSelectedIndex(Math.max(0, outlineHeadings.length - 1));
        return;
      }
      if (key.return) {
        // Jump to heading line in the note
        const heading = outlineHeadings[outlineSelectedIndex];
        if (heading) {
          setNoteScrollOffset(heading.lineNumber);
          setMode("view");
        }
        return;
      }
    }
  });

  // ─── Render ───
  const renderContentPane = (contentWidth: number, mainHeight: number) => {
    if (mode === "help") {
      return (
        <HelpPanel
          width={contentWidth}
          height={mainHeight}
          scrollOffset={helpScrollOffset}
        />
      );
    }
    if (mode === "ai-review") {
      return (
        <ChangesPanel
          changes={pendingChanges}
          excluded={reviewExcluded}
          selectedIndex={reviewIndex}
          scrollOffset={reviewScroll}
          width={contentWidth}
          height={mainHeight}
        />
      );
    }
    if (mode === "ai-summary") {
      return (
        <AISummaryPanel
          noteName={activeNote?.name ?? ""}
          summary={summaryText}
          isLoading={summaryLoading}
          width={contentWidth}
          height={mainHeight}
          scrollOffset={summaryScrollOffset}
        />
      );
    }
    if (mode === "ai-suggestions") {
      return (
        <Box flexDirection="column" width={contentWidth} height={mainHeight}>
          {activeNote && (
            <NoteView
              note={activeNote}
              width={contentWidth}
              height={mainHeight - Math.min(suggestedTags.length + suggestedLinks.length + 2, 10)}
              scrollOffset={noteScrollOffset}
              isBookmarked={activeNote ? bookmarkedPaths.has(activeNote.relativePath) : false}
            />
          )}
          <AISuggestionsBar
            tags={suggestedTags}
            links={suggestedLinks}
            selectedIndex={suggestionsSelectedIndex}
            width={contentWidth}
          />
          {suggestionsLoading && (
            <Box paddingX={2}>
              <Text color={ACCENT} italic>Loading suggestions...</Text>
            </Box>
          )}
        </Box>
      );
    }
    if (mode === "search") {
      if (searchMode === "semantic") {
        // Show semantic results in FuzzyFinder-style display
        const semanticAsFuzzy = semanticResults.map((r) => ({
          item: r.note,
          score: r.score,
          matches: [] as number[],
        }));
        return (
          <FuzzyFinder
            query={searchQuery}
            results={semanticAsFuzzy}
            selectedIndex={searchSelectedIndex}
            width={contentWidth}
            height={mainHeight}
            searchMode="semantic"
          />
        );
      }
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
    if (mode === "bookmarks") {
      return (
        <BookmarksPanel
          bookmarks={bookmarkNotes}
          selectedIndex={bookmarkSelectedIndex}
          width={contentWidth}
          height={mainHeight}
        />
      );
    }
    if (mode === "kanban") {
      return (
        <KanbanView
          board={kanbanBoard}
          selectedColumn={kanbanColumn}
          selectedRow={kanbanRow}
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
          localNoteName={graphLocalNote ?? undefined}
        />
      );
    }
    if (mode === "outline") {
      const outlineWidth = Math.max(20, Math.min(40, Math.floor(contentWidth * 0.3)));
      const noteWidth = contentWidth - outlineWidth - 1;
      return (
        <Box flexDirection="row" width={contentWidth} height={mainHeight}>
          <NoteView
            note={activeNote}
            width={noteWidth}
            height={mainHeight}
            scrollOffset={noteScrollOffset}
            isBookmarked={activeNote ? bookmarkedPaths.has(activeNote.relativePath) : false}
          />
          <Box flexDirection="column" width={1} height={mainHeight}>
            {Array.from({ length: mainHeight }, (_, i) => (
              <Text key={i} color={TEXT_DIM}>{VERTICAL_BAR_THIN}</Text>
            ))}
          </Box>
          <OutlinePanel
            headings={outlineHeadings}
            width={outlineWidth}
            height={mainHeight}
            selectedIndex={outlineSelectedIndex}
          />
        </Box>
      );
    }
    if (mode === "edit" && editorState && activeNote) {
      return (
        <EditorView
          state={editorState}
          noteName={activeNote.name}
          width={contentWidth}
          height={mainHeight}
          commandLine={editorCommandLine}
        />
      );
    }
    return (
      <NoteView
        note={activeNote}
        width={contentWidth}
        height={mainHeight}
        scrollOffset={noteScrollOffset}
        isBookmarked={activeNote ? bookmarkedPaths.has(activeNote.relativePath) : false}
      />
    );
  };

  const separator = (height: number) => (
    <Box flexDirection="column" width={1} height={height}>
      {Array.from({ length: height }, (_, i) => (
        <Text key={i} color={TEXT_DIM}>{VERTICAL_BAR_THIN}</Text>
      ))}
    </Box>
  );

  const plainNote = (note: VaultNote | null, width: number, height: number, scroll: number, focused: boolean) => (
    <NoteView
      note={note}
      width={width}
      height={height}
      scrollOffset={scroll}
      focused={focused}
      isBookmarked={note ? bookmarkedPaths.has(note.relativePath) : false}
    />
  );

  const renderNotes = () => {
    const { active, other } = panes;
    const activePane = chatFocused
      ? editorState && activeNote
        ? <EditorView state={editorState} noteName={activeNote.name} width={active.width} height={active.height} commandLine={null} />
        : plainNote(activeNote, active.width, active.height, noteScrollOffset, false)
      : renderContentPane(active.width, active.height);
    if (!split || !other) return activePane;

    const otherPane = plainNote(split.note, other.width, other.height, split.scroll, false);
    const [first, second] = split.activeFirst ? [activePane, otherPane] : [otherPane, activePane];
    return (
      <Box flexDirection={split.dir === "v" ? "row" : "column"}>
        {first}
        {split.dir === "v" ? separator(mainHeight) : <Text color={TEXT_DIM}>{repeat(SEPARATOR_THIN, active.width)}</Text>}
        {second}
      </Box>
    );
  };

  const renderPanes = () => {
    if (fullWidthMode) return renderContentPane(contentWidth, mainHeight);
    const { chatWidth } = panes;
    return (
      <>
        {chatWidth < contentWidth && renderNotes()}
        {chatWidth > 0 && chatWidth < contentWidth && separator(mainHeight)}
        {chatWidth > 0 && (
          <AIChatPanel
            messages={chatMessages}
            currentInput={chatInput}
            isStreaming={chatStreaming}
            streamingText={chatStreamingText}
            status={chatStatus}
            pendingCount={pendingChanges.length}
            sources={chatSources}
            width={chatWidth}
            height={mainHeight}
            scrollOffset={chatScrollOffset}
            focused={chatFocused}
          />
        )}
      </>
    );
  };

  const toastWidth = Math.max(20, contentWidth - 4);
  const toastHeight = toasts.reduce((sum, t) => sum + toastLines(t.text, toastWidth).length, 0);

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
    if (mode === "template-pick") {
      return (
        <Box position="absolute" marginLeft={Math.floor(columns / 4)} marginTop={Math.floor(rows / 4)}>
          <TemplatePicker
            templates={availableTemplates}
            selectedIndex={templateSelectedIndex}
            noteName={pendingNoteName}
            width={Math.floor(columns / 2)}
          />
        </Box>
      );
    }
    if (mode === "confirm") {
      return (
        <Box position="absolute" marginLeft={Math.floor(columns / 4)} marginTop={Math.floor(rows / 3)}>
          <Box borderStyle="round" borderColor={COLOR_ERROR} paddingX={1} flexDirection="column">
            <Text bold color={COLOR_ERROR}>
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
        {showSidebar && <Box flexDirection="column" width={sidebarWidth}>
          <Sidebar
            vault={vault}
            visibleEntries={visibleEntries}
            selectedIndex={selectedIndex}
            width={sidebarWidth}
            height={sidebarMainHeight}
            activeNotePath={activeNote?.path}
            bookmarkedPaths={bookmarkedPaths}
            pinnedNotes={pinnedNotes}
          />
          {showPreview && mode === "browse" && (
            <NotePreview
              note={previewNote}
              width={sidebarWidth}
              height={previewHeight}
            />
          )}
        </Box>}
        {showSidebar && separator(mainHeight)}

        {/* Right column: content */}
        {renderPanes()}
      </Box>

      {/* Overlays */}
      {renderOverlay()}

      {/* Toast notifications */}
      {toasts.length > 0 && (
        <Box position="absolute" marginTop={Math.max(0, rows - 3 - toastHeight)} marginLeft={sidebarWidth + 3}>
          <Toast messages={toasts} width={toastWidth} onExpire={removeToast} />
        </Box>
      )}

      {/* Search bar (only shown when active) */}
      <SearchBar
        query={mode === "search" ? searchQuery : ""}
        isActive={mode === "search"}
        resultCount={mode === "search" ? (searchMode === "name" ? searchResults.length : searchMode === "content" ? contentResults.length : semanticResults.length) : undefined}
      />
      {/* In-note search bar (/ in view mode) */}
      {viewSearchActive && (
        <Box height={1}>
          <Text color={ACCENT} bold>{"/"}</Text>
          <Text>{viewSearchQuery}</Text>
          <Text color={ACCENT}>{"\u2588"}</Text>
          {viewSearchMatches.length > 0 && (
            <Text color={TEXT_DIM}>{"  "}{viewSearchMatchIdx + 1}/{viewSearchMatches.length}  n:next N:prev</Text>
          )}
          {viewSearchQuery && viewSearchMatches.length === 0 && (
            <Text color={COLOR_WARNING}>{"  "}no matches</Text>
          )}
        </Box>
      )}

      {/* Status bar */}
      <StatusBar
        mode={mode}
        notePath={activeNote?.relativePath}
        hint={windowPending ? "^W  w/h/j/k/l:move  v/s:split  c:close  o:only  b:sidebar" : undefined}
        canGoBack={historyRef.current.canGoBack()}
        canGoForward={historyRef.current.canGoForward()}
        pomodoroText={pomodoro.state.running ? `${phaseLabel(pomodoro.state.phase)} ${formatTime(pomodoro.state.remaining)}` : undefined}
        pomodoroColor={pomodoro.state.phase === "work" ? "#ef4444" : "#22c55e"}
      />
    </Box>
  );
}
