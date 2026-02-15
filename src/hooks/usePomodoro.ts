/**
 * React hook for Pomodoro timer state management.
 */

import { useState, useEffect, useCallback, useRef } from "react";
import {
  type PomodoroState,
  type PomodoroConfig,
  DEFAULT_POMODORO_CONFIG,
  createInitialState,
  startWork,
  nextPhase,
} from "../lib/pomodoro.js";

export interface UsePomodoroReturn {
  state: PomodoroState;
  start: () => void;
  stop: () => void;
  skip: () => void;
}

export function usePomodoro(
  config: PomodoroConfig = DEFAULT_POMODORO_CONFIG,
  onPhaseComplete?: (state: PomodoroState) => void,
): UsePomodoroReturn {
  const [state, setState] = useState<PomodoroState>(createInitialState());
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const onPhaseCompleteRef = useRef(onPhaseComplete);
  onPhaseCompleteRef.current = onPhaseComplete;

  // Tick every second when running
  const hasTimeLeft = state.remaining > 0;
  useEffect(() => {
    if (state.running && hasTimeLeft) {
      intervalRef.current = setInterval(() => {
        setState((prev) => {
          if (prev.remaining <= 1) {
            // Phase complete
            const next = nextPhase(prev, config);
            // Schedule callback for after render
            setTimeout(() => onPhaseCompleteRef.current?.(prev), 0);
            return next;
          }
          return { ...prev, remaining: prev.remaining - 1 };
        });
      }, 1000);

      return () => {
        if (intervalRef.current) {
          clearInterval(intervalRef.current);
          intervalRef.current = null;
        }
      };
    }
  }, [state.running, hasTimeLeft, config]);

  const start = useCallback(() => {
    setState(startWork(config));
  }, [config]);

  const stop = useCallback(() => {
    setState(createInitialState());
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const skip = useCallback(() => {
    setState((prev) => {
      if (!prev.running) return prev;
      return nextPhase(prev, config);
    });
  }, [config]);

  return { state, start, stop, skip };
}
