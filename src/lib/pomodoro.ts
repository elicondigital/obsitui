/**
 * Pomodoro timer logic.
 * Default: 25min work, 5min short break, 15min long break after 4 cycles.
 */

export interface PomodoroConfig {
  workMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  cyclesBeforeLongBreak: number;
}

export const DEFAULT_POMODORO_CONFIG: PomodoroConfig = {
  workMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  cyclesBeforeLongBreak: 4,
};

export type PomodoroPhase = "work" | "short-break" | "long-break" | "idle";

export interface PomodoroState {
  phase: PomodoroPhase;
  /** Remaining seconds in current phase */
  remaining: number;
  /** How many work cycles completed in current session */
  completedCycles: number;
  /** Is the timer actively running? */
  running: boolean;
}

export function createInitialState(): PomodoroState {
  return {
    phase: "idle",
    remaining: 0,
    completedCycles: 0,
    running: false,
  };
}

/**
 * Start a work session.
 */
export function startWork(config: PomodoroConfig = DEFAULT_POMODORO_CONFIG, completedCycles = 0): PomodoroState {
  return {
    phase: "work",
    remaining: config.workMinutes * 60,
    completedCycles,
    running: true,
  };
}

/**
 * Determine the next phase after current one completes.
 */
export function nextPhase(
  state: PomodoroState,
  config: PomodoroConfig = DEFAULT_POMODORO_CONFIG,
): PomodoroState {
  if (state.phase === "work") {
    const cycles = state.completedCycles + 1;
    if (cycles >= config.cyclesBeforeLongBreak) {
      return {
        phase: "long-break",
        remaining: config.longBreakMinutes * 60,
        completedCycles: 0,
        running: true,
      };
    }
    return {
      phase: "short-break",
      remaining: config.shortBreakMinutes * 60,
      completedCycles: cycles,
      running: true,
    };
  }

  // After any break, start work again
  return startWork(config, state.completedCycles);
}

/**
 * Format remaining seconds as MM:SS.
 */
export function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/**
 * Get a label for the current phase.
 */
export function phaseLabel(phase: PomodoroPhase): string {
  switch (phase) {
    case "work": return "Focus";
    case "short-break": return "Break";
    case "long-break": return "Long Break";
    case "idle": return "Idle";
  }
}
