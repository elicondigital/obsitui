import { describe, it, expect } from "vitest";
import { NavigationHistory } from "../src/lib/history.js";
import type { VaultNote } from "../src/lib/vault.js";

function makeNote(name: string): VaultNote {
  return {
    path: `/vault/${name}.md`,
    relativePath: `${name}.md`,
    name,
  };
}

describe("NavigationHistory", () => {
  it("starts empty", () => {
    const history = new NavigationHistory();
    expect(history.canGoBack()).toBe(false);
    expect(history.canGoForward()).toBe(false);
  });

  it("can go back after pushing two notes", () => {
    const history = new NavigationHistory();
    history.push(makeNote("a"));
    history.push(makeNote("b"));

    expect(history.canGoBack()).toBe(true);
    const prev = history.back();
    expect(prev).not.toBeNull();
    expect(prev!.name).toBe("a");
  });

  it("can go forward after going back", () => {
    const history = new NavigationHistory();
    history.push(makeNote("a"));
    history.push(makeNote("b"));

    history.back();
    expect(history.canGoForward()).toBe(true);
    const next = history.forward();
    expect(next).not.toBeNull();
    expect(next!.name).toBe("b");
  });

  it("clears forward history on new push", () => {
    const history = new NavigationHistory();
    history.push(makeNote("a"));
    history.push(makeNote("b"));
    history.push(makeNote("c"));

    history.back(); // at b
    history.push(makeNote("d")); // should clear c from forward

    expect(history.canGoForward()).toBe(false);
  });

  it("returns null when going back past the beginning", () => {
    const history = new NavigationHistory();
    history.push(makeNote("a"));

    expect(history.back()).toBeNull();
  });

  it("returns null when going forward past the end", () => {
    const history = new NavigationHistory();
    history.push(makeNote("a"));

    expect(history.forward()).toBeNull();
  });

  it("serialize returns paths and position", () => {
    const history = new NavigationHistory();
    history.push(makeNote("a"));
    history.push(makeNote("b"));
    history.push(makeNote("c"));
    history.back(); // position at b

    const data = history.serialize();
    expect(data.paths).toEqual(["/vault/a.md", "/vault/b.md", "/vault/c.md"]);
    expect(data.position).toBe(1);
  });

  it("serialize returns empty for fresh history", () => {
    const history = new NavigationHistory();
    const data = history.serialize();
    expect(data.paths).toEqual([]);
    expect(data.position).toBe(-1);
  });

  it("restore rebuilds history from serialized data", () => {
    const history = new NavigationHistory();
    history.push(makeNote("a"));
    history.push(makeNote("b"));
    history.push(makeNote("c"));
    history.back(); // at b

    const data = history.serialize();

    // Create new history and restore
    const restored = new NavigationHistory();
    restored.restore(data, (p) => {
      const name = p.replace("/vault/", "").replace(".md", "");
      return makeNote(name);
    });

    expect(restored.current()?.name).toBe("b");
    expect(restored.canGoBack()).toBe(true);
    expect(restored.canGoForward()).toBe(true);

    const prev = restored.back();
    expect(prev?.name).toBe("a");

    restored.forward(); // back to b
    const next = restored.forward();
    expect(next?.name).toBe("c");
  });

  it("restore handles missing notes gracefully", () => {
    const data = { paths: ["/vault/a.md", "/vault/missing.md", "/vault/c.md"], position: 2 };
    const restored = new NavigationHistory();
    restored.restore(data, (p) => {
      if (p.includes("missing")) return undefined;
      const name = p.replace("/vault/", "").replace(".md", "");
      return makeNote(name);
    });

    // Only 2 notes resolved, position clamped to 1
    expect(restored.canGoBack()).toBe(true);
    const prev = restored.back();
    expect(prev?.name).toBe("a");
  });
});
