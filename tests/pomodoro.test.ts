import { describe, it, expect } from "vitest";
import {
  DEFAULT_POMODORO_CONFIG,
  createInitialState,
  startWork,
  nextPhase,
  formatTime,
  phaseLabel,
} from "../src/lib/pomodoro.js";

describe("pomodoro", () => {
  it("creates idle initial state", () => {
    const state = createInitialState();
    expect(state.phase).toBe("idle");
    expect(state.remaining).toBe(0);
    expect(state.running).toBe(false);
  });

  it("starts work session with correct duration", () => {
    const state = startWork();
    expect(state.phase).toBe("work");
    expect(state.remaining).toBe(25 * 60);
    expect(state.running).toBe(true);
  });

  it("transitions from work to short break", () => {
    const workState = startWork();
    const breakState = nextPhase(workState);
    expect(breakState.phase).toBe("short-break");
    expect(breakState.remaining).toBe(5 * 60);
    expect(breakState.completedCycles).toBe(1);
  });

  it("transitions to long break after 4 work cycles", () => {
    let state = startWork(DEFAULT_POMODORO_CONFIG, 3); // already 3 cycles done
    const breakState = nextPhase(state);
    expect(breakState.phase).toBe("long-break");
    expect(breakState.remaining).toBe(15 * 60);
    expect(breakState.completedCycles).toBe(0); // resets
  });

  it("transitions from break back to work", () => {
    const breakState = {
      phase: "short-break" as const,
      remaining: 0,
      completedCycles: 2,
      running: true,
    };
    const workState = nextPhase(breakState);
    expect(workState.phase).toBe("work");
    expect(workState.remaining).toBe(25 * 60);
    expect(workState.completedCycles).toBe(2);
  });

  it("formats time correctly", () => {
    expect(formatTime(0)).toBe("00:00");
    expect(formatTime(60)).toBe("01:00");
    expect(formatTime(90)).toBe("01:30");
    expect(formatTime(25 * 60)).toBe("25:00");
    expect(formatTime(5)).toBe("00:05");
  });

  it("returns correct phase labels", () => {
    expect(phaseLabel("work")).toBe("Focus");
    expect(phaseLabel("short-break")).toBe("Break");
    expect(phaseLabel("long-break")).toBe("Long Break");
    expect(phaseLabel("idle")).toBe("Idle");
  });

  it("supports custom config", () => {
    const config = {
      workMinutes: 50,
      shortBreakMinutes: 10,
      longBreakMinutes: 30,
      cyclesBeforeLongBreak: 2,
    };
    const state = startWork(config);
    expect(state.remaining).toBe(50 * 60);

    // After 1 work session, should get short break
    const break1 = nextPhase(state, config);
    expect(break1.phase).toBe("short-break");
    expect(break1.remaining).toBe(10 * 60);

    // After 2nd work session, should get long break
    const work2 = startWork(config, 1);
    const longBreak = nextPhase(work2, config);
    expect(longBreak.phase).toBe("long-break");
    expect(longBreak.remaining).toBe(30 * 60);
  });
});
