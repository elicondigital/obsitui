import { describe, it, expect } from "vitest";
import { layoutPanes, movePane, type PaneState } from "../src/lib/panes.js";

const state = (over: Partial<PaneState> = {}): PaneState => ({ split: null, chatOpen: false, focus: "note", ...over });
const v = (activeFirst = true) => ({ dir: "v" as const, activeFirst });
const s = (activeFirst = true) => ({ dir: "s" as const, activeFirst });

describe("movePane", () => {
  it("has nowhere to go with one pane", () => {
    for (const key of ["w", "h", "j", "k", "l"] as const) expect(movePane(state(), key)).toBeNull();
  });
  it("moves between a note and the chat on its right", () => {
    expect(movePane(state({ chatOpen: true }), "l")).toEqual({ focus: "chat", swap: false });
    expect(movePane(state({ chatOpen: true, focus: "chat" }), "h")).toEqual({ focus: "note", swap: false });
    expect(movePane(state({ chatOpen: true }), "h")).toBeNull();
  });
  it("swaps notes in the direction of the split only", () => {
    expect(movePane(state({ split: v() }), "l")).toEqual({ focus: "note", swap: true });
    expect(movePane(state({ split: v() }), "j")).toBeNull();
    expect(movePane(state({ split: v(false) }), "h")).toEqual({ focus: "note", swap: true });
    expect(movePane(state({ split: s() }), "j")).toEqual({ focus: "note", swap: true });
    expect(movePane(state({ split: s(false) }), "k")).toEqual({ focus: "note", swap: true });
  });
  it("goes left from chat to the nearest note", () => {
    expect(movePane(state({ split: v(), chatOpen: true, focus: "chat" }), "h")).toEqual({ focus: "note", swap: true });
    expect(movePane(state({ split: v(false), chatOpen: true, focus: "chat" }), "h")).toEqual({ focus: "note", swap: false });
  });
  it("w visits every pane and returns to the start", () => {
    let now = state({ split: v(), chatOpen: true });
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      const move = movePane(now, "w")!;
      const split = move.swap ? v(!now.split!.activeFirst) : now.split;
      now = { ...now, focus: move.focus, split };
      seen.push(now.focus === "chat" ? "chat" : now.split!.activeFirst ? "first" : "second");
    }
    expect(seen).toEqual(["second", "chat", "first"]);
  });
});

describe("layoutPanes", () => {
  it("fills the width exactly, separators included", () => {
    const l = layoutPanes(151, 40, state({ split: v(), chatOpen: true }));
    expect(l.active.width + l.other!.width + 1 + 1 + l.chatWidth).toBe(151);
  });
  it("fills the height exactly when stacked", () => {
    const l = layoutPanes(90, 31, state({ split: s() }));
    expect(l.active.height + l.other!.height + 1).toBe(31);
    expect(l.active.width).toBe(90);
  });
  it("gives the focused pane the whole area when there is no room to share", () => {
    const l = layoutPanes(60, 12, state({ split: v(), chatOpen: true }));
    expect(l).toEqual({ active: { width: 60, height: 12 }, other: null, chatWidth: 0 });
    expect(layoutPanes(60, 12, state({ chatOpen: true, focus: "chat" })).chatWidth).toBe(60);
  });
  it("drops the second note before the chat when space is short", () => {
    const l = layoutPanes(97, 30, state({ split: v(), chatOpen: true }));
    expect(l.other).toBeNull();
    expect(l.chatWidth).toBeGreaterThan(0);
  });
});
