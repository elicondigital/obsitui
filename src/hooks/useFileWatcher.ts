import { useEffect, useRef, useCallback } from "react";
import * as fs from "node:fs";
import * as path from "node:path";

/**
 * Watch a vault directory for file changes and call onChanged when
 * markdown files are added, modified, or removed.
 *
 * Uses Node's recursive fs.watch with debouncing to avoid
 * excessive refreshes during bulk operations.
 */
export function useFileWatcher(
  vaultPath: string,
  onChanged: () => void,
  /** Debounce interval in ms (default 500ms) */
  debounceMs = 500,
) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const watcherRef = useRef<fs.FSWatcher | null>(null);

  const debouncedOnChanged = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      onChanged();
    }, debounceMs);
  }, [onChanged, debounceMs]);

  useEffect(() => {
    const absPath = path.resolve(vaultPath);

    try {
      watcherRef.current = fs.watch(
        absPath,
        { recursive: true },
        (eventType, filename) => {
          if (!filename) return;

          // Only react to markdown file changes
          const ext = path.extname(filename).toLowerCase();
          if (ext !== ".md" && ext !== ".markdown") return;

          // Ignore .obsidian, .trash, .git, node_modules
          const parts = filename.split(path.sep);
          if (
            parts.some(
              (p) =>
                p === ".obsidian" ||
                p === ".trash" ||
                p === ".git" ||
                p === "node_modules",
            )
          ) {
            return;
          }

          debouncedOnChanged();
        },
      );
    } catch {
      // fs.watch may not be supported on all platforms or may fail
      // for certain paths — silently degrade
    }

    return () => {
      if (watcherRef.current) {
        watcherRef.current.close();
        watcherRef.current = null;
      }
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [vaultPath, debouncedOnChanged]);
}
