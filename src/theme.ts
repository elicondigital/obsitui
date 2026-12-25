/**
 * Unified design system for obsitui.
 *
 * Design philosophy:
 *  - Obsidian-inspired purple/violet accent with warm secondary tones
 *  - Rich but not garish — terminal 256 colors used thoughtfully
 *  - Clear spatial hierarchy with decorative unicode
 *  - Personality through iconography and typographic detail
 *  - Dark-first design that pops on any terminal
 *
 * Terminal constraints: 256 colors, monospace, no sub-pixel rendering.
 * We use Ink's hex color support (#RRGGBB maps to nearest 256 color).
 */

// ─── Accent & Brand ───

/** Primary accent — Obsidian-inspired purple */
export const ACCENT = "#a78bfa"; // violet-400
/** Secondary accent — warm amber for interactive highlights */
export const ACCENT_SECONDARY = "#fbbf24"; // amber-400
/** Tertiary accent — teal for links and connections */
export const ACCENT_TERTIARY = "#2dd4bf"; // teal-400

// ─── Text Hierarchy ───

/** Primary text color — main content (null = terminal default) */
export const TEXT_PRIMARY = undefined; // white/default
/** Secondary text — labels, metadata */
export const TEXT_SECONDARY = "#9ca3af"; // gray-400
/** Muted text — hints, footers, very low priority */
export const TEXT_MUTED = "#6b7280"; // gray-500
/** Dimmed — tree lines, barely visible structural elements */
export const TEXT_DIM = "#4b5563"; // gray-600

// ─── Surfaces ───

/** Border color for inactive/unfocused panels */
export const BORDER_DIM = "#4b5563"; // gray-600
/** Border color for focused/active panels */
export const BORDER_FOCUS = ACCENT;

// ─── Semantic Colors ───

export const COLOR_SUCCESS = "#34d399"; // emerald-400
export const COLOR_WARNING = "#fbbf24"; // amber-400
export const COLOR_ERROR = "#f87171"; // red-400
export const COLOR_INFO = "#60a5fa"; // blue-400

// ─── Heading Hierarchy ───

export const HEADING_H1_COLOR = "#e879f9"; // fuchsia-400
export const HEADING_H2_COLOR = ACCENT; // violet
export const HEADING_H3_COLOR = ACCENT_TERTIARY; // teal
export const HEADING_MINOR_COLOR = TEXT_SECONDARY;

// ─── Content ───

export const CODE_COLOR = "#34d399"; // emerald-400
export const CODE_BG_HINT = "#1f2937"; // a hint color for code block labels
export const LINK_COLOR = "#60a5fa"; // blue-400
export const WIKILINK_COLOR = ACCENT_TERTIARY; // teal
export const BLOCKQUOTE_COLOR = TEXT_SECONDARY;
export const HIGHLIGHT_COLOR = "#fde047"; // yellow-300

// ─── Sidebar ───

export const SIDEBAR_FOLDER_COLOR = ACCENT_SECONDARY; // amber folders
export const SIDEBAR_FILE_COLOR = TEXT_SECONDARY;
export const SIDEBAR_SELECTED_COLOR = ACCENT;
export const SIDEBAR_ACTIVE_COLOR = "#e879f9"; // fuchsia — the open note

// ─── Mode Colors (for StatusBar badge) ───

export const MODE_COLORS: Record<string, string> = {
  browse: ACCENT,
  view: "#e879f9", // fuchsia
  search: ACCENT_SECONDARY,
  backlinks: ACCENT_TERTIARY,
  tags: "#fb923c", // orange-400
  graph: "#a78bfa", // violet
  "link-select": ACCENT_TERTIARY,
  command: ACCENT_SECONDARY,
  input: ACCENT_SECONDARY,
  confirm: COLOR_ERROR,
  bookmarks: "#fb923c", // orange
  "template-pick": ACCENT_SECONDARY,
  "ai-chat": "#818cf8", // indigo-400
  "ai-review": "#818cf8",
  "ai-summary": "#818cf8",
  "ai-suggestions": "#818cf8",
  kanban: "#34d399", // emerald-400
  edit: "#f472b6",   // pink-400
  help: TEXT_SECONDARY,
};

// ─── Unicode Characters ───

/** Folder indicators */
export const ICON_FOLDER_OPEN = "\u25BE "; // ▾ (small down triangle)
export const ICON_FOLDER_CLOSED = "\u25B8 "; // ▸ (small right triangle)
export const ICON_FILE_MD = "\u25C7 "; // ◇
export const ICON_FILE = "\u25C7 "; // ◇

/** Selection & navigation */
export const ICON_SELECTED = "\u25B8"; // ▸
export const ICON_CURSOR = "\u2588"; // █
export const ICON_ARROW_RIGHT = "\u25B6"; // ▶
export const ICON_ARROW_LEFT = "\u25C0"; // ◀
export const ICON_DOT = "\u25CF"; // ●
export const ICON_DOT_EMPTY = "\u25CB"; // ○
export const ICON_DIAMOND = "\u25C6"; // ◆

/** List bullets */
export const BULLET = "\u2022"; // •
export const CHECKBOX_DONE = "\u25C9"; // ◉
export const CHECKBOX_EMPTY = "\u25CB"; // ○

/** Separators */
export const SEPARATOR_THIN = "\u2500"; // ─
export const SEPARATOR_DOT = "\u00B7"; // ·
export const VERTICAL_BAR = "\u2502"; // │
export const VERTICAL_BAR_THIN = "\u2506"; // ┆

/** Code block frame */
export const CODE_TOP_LEFT = "\u256D"; // ╭
export const CODE_BOTTOM_LEFT = "\u2570"; // ╰
export const CODE_TOP_RIGHT = "\u256E"; // ╮
export const CODE_BOTTOM_RIGHT = "\u256F"; // ╯
export const CODE_HORIZONTAL = "\u2500"; // ─
export const CODE_VERTICAL = "\u2502"; // │

/** Section icons */
export const ICON_AI = "\u2726"; // ✦
export const ICON_SEARCH = "\u2315"; // ⌕
export const ICON_BOOKMARK = "\u2605"; // ★
export const ICON_TAG = "#";
export const ICON_LINK = "\u21C4"; // ⇄
export const ICON_GRAPH = "\u2B2A"; // ⬪
export const ICON_DAILY = "\u25C8"; // ◈
export const ICON_HELP = "?";

/** Callout icons — refined */
export const CALLOUT_ICONS: Record<string, string> = {
  note: "\u2139", // ℹ
  info: "\u2139", // ℹ
  tip: "\u2736", // ✶
  hint: "\u2736", // ✶
  important: "\u2605", // ★
  warning: "\u26A0", // ⚠
  caution: "\u26A0", // ⚠
  danger: "\u2716", // ✖
  error: "\u2716", // ✖
  bug: "\u25C6", // ◆
  example: "\u25B6", // ▶
  quote: "\u201C", // "
  abstract: "\u2261", // ≡
  summary: "\u2261", // ≡
  todo: "\u25CB", // ○
  success: "\u2714", // ✔
  check: "\u2714", // ✔
  done: "\u2714", // ✔
  question: "\u003F", // ?
  help: "\u003F", // ?
  faq: "\u003F", // ?
  failure: "\u2718", // ✘
  fail: "\u2718", // ✘
  missing: "\u2718", // ✘
};

/** Toast icons */
export const TOAST_ICONS: Record<string, string> = {
  info: "\u2139",    // ℹ
  success: "\u2714", // ✔
  error: "\u2716",   // ✖
  warning: "\u26A0", // ⚠
};

// ─── Helpers ───

/** Repeat a character, floored to avoid negative */
export function repeat(ch: string, n: number): string {
  return ch.repeat(Math.max(0, Math.floor(n)));
}


