import { describe, it, expect } from "vitest";
import { toastLines } from "../src/components/Toast.js";

describe("toastLines", () => {
  it("wraps a long message to the width without losing any of it", () => {
    const text = "Nothing applied. Changed on disk since: Daily/2026-12-24.md. Discard or untick";
    const lines = toastLines(text, 30);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.every((l) => l.length <= 26)).toBe(true); // leaves room for the icon
    expect(lines.join("")).toBe(text);
  });
});
