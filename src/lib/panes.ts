/**
 * Split-pane layout: up to two notes, with the AI chat docked on the right.
 *
 * The focused note is always the app's active note, so every note command
 * works in either pane; moving between notes swaps which one is active.
 */

export interface NoteSplit {
  /** v = side by side, s = stacked */
  dir: "v" | "s";
  /** Whether the active note is the left/top one */
  activeFirst: boolean;
}

export interface PaneState {
  split: NoteSplit | null;
  chatOpen: boolean;
  focus: "note" | "chat";
}

export type PaneKey = "w" | "h" | "j" | "k" | "l";

export interface PaneMove {
  focus: "note" | "chat";
  /** Whether the other note becomes the active one */
  swap: boolean;
}

/** Where a Ctrl+W motion leads, or null if there is no pane that way. */
export function movePane({ split, chatOpen, focus }: PaneState, key: PaneKey): PaneMove | null {
  const activeSlot = split && !split.activeFirst ? 1 : 0;
  const toSlot = (slot: number): PaneMove => ({ focus: "note", swap: slot !== activeSlot });
  const toChat: PaneMove = { focus: "chat", swap: false };

  if (key === "w") {
    const order = [toSlot(0), ...(split ? [toSlot(1)] : []), ...(chatOpen ? [toChat] : [])];
    if (order.length === 1) return null;
    const current = focus === "chat" ? order.length - 1 : activeSlot;
    return order[(current + 1) % order.length]!;
  }

  if (focus === "chat") {
    if (key !== "h") return null;
    return toSlot(split?.dir === "v" ? 1 : activeSlot);
  }
  if (split?.dir === "v" && key === "l" && activeSlot === 0) return toSlot(1);
  if (split?.dir === "v" && key === "h" && activeSlot === 1) return toSlot(0);
  if (split?.dir === "s" && key === "j" && activeSlot === 0) return toSlot(1);
  if (split?.dir === "s" && key === "k" && activeSlot === 1) return toSlot(0);
  return key === "l" && chatOpen ? toChat : null;
}

const MIN_CHAT_WIDTH = 40;
const MIN_NOTE_WIDTH = 36;
const MIN_NOTE_HEIGHT = 8;

interface Size {
  width: number;
  height: number;
}

export interface PaneLayout {
  /** The active note's pane */
  active: Size;
  /** The other note's pane, or null when hidden for lack of room */
  other: Size | null;
  /** 0 when the chat is hidden; the full width when it hides the notes */
  chatWidth: number;
}

/** Share the content area between panes, leaving one cell between neighbours. */
export function layoutPanes(width: number, height: number, { split, chatOpen, focus }: PaneState): PaneLayout {
  let chatWidth = 0;
  let noteWidth = width;
  if (chatOpen) {
    if (width >= MIN_CHAT_WIDTH + MIN_NOTE_WIDTH + 1) {
      chatWidth = Math.max(MIN_CHAT_WIDTH, Math.min(90, Math.floor(width * 0.45)));
      noteWidth = width - chatWidth - 1;
    } else if (focus === "chat") {
      return { active: { width, height }, other: null, chatWidth: width };
    }
  }

  const whole = { active: { width: noteWidth, height }, other: null, chatWidth };
  if (!split) return whole;

  const total = (split.dir === "v" ? noteWidth : height) - 1;
  if (total < 2 * (split.dir === "v" ? MIN_NOTE_WIDTH : MIN_NOTE_HEIGHT)) return whole;
  const first = Math.ceil(total / 2);
  const [active, other] = split.activeFirst ? [first, total - first] : [total - first, first];
  const size = (n: number): Size => (split.dir === "v" ? { width: n, height } : { width: noteWidth, height: n });
  return { active: size(active), other: size(other), chatWidth };
}
