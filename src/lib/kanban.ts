/**
 * Kanban board: scan notes for checkbox tasks, group by status.
 */

import * as fs from "node:fs";
import type { VaultNote } from "./vault.js";
import { loadNote } from "./vault.js";

export type TaskStatus = "todo" | "in-progress" | "done";

export interface KanbanTask {
  text: string;
  status: TaskStatus;
  noteName: string;
  notePath: string;
  /** Line number (1-based) in the source file */
  lineNumber: number;
}

export interface KanbanBoard {
  todo: KanbanTask[];
  inProgress: KanbanTask[];
  done: KanbanTask[];
}

/**
 * Parse a single line and extract a task if it matches checkbox patterns.
 * - [ ] = todo
 * - [/] or - [-] = in-progress
 * - [x] or - [X] = done
 */
export function parseTaskLine(line: string, lineNumber: number, noteName: string, notePath: string): KanbanTask | null {
  const match = line.match(/^\s*-\s*\[([ x/X-])\]\s*(.+)/);
  if (!match) return null;

  const marker = match[1]!;
  const text = match[2]!.trim();

  let status: TaskStatus;
  if (marker === " ") {
    status = "todo";
  } else if (marker === "/" || marker === "-") {
    status = "in-progress";
  } else {
    status = "done";
  }

  return { text, status, noteName, notePath, lineNumber };
}

/**
 * Scan all notes for checkbox tasks and build a kanban board.
 */
export function buildKanbanBoard(notes: VaultNote[]): KanbanBoard {
  const board: KanbanBoard = { todo: [], inProgress: [], done: [] };

  for (const note of notes) {
    const loaded = note.content ? note : loadNote(note);
    if (!loaded.content) continue;

    const lines = loaded.content.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const task = parseTaskLine(lines[i]!, (loaded.bodyLine ?? 0) + i + 1, note.name, note.path);
      if (!task) continue;

      switch (task.status) {
        case "todo":
          board.todo.push(task);
          break;
        case "in-progress":
          board.inProgress.push(task);
          break;
        case "done":
          board.done.push(task);
          break;
      }
    }
  }

  return board;
}

/**
 * Toggle a task's status in-place in the source file.
 * Returns the new status. Throws if the task is no longer on that line.
 *
 * Cycle: todo → in-progress → done → todo
 */
export function toggleTaskStatus(task: KanbanTask): TaskStatus {
  const content = fs.readFileSync(task.notePath, "utf-8");
  const lines = content.split("\n");
  const lineIdx = task.lineNumber - 1;

  const line = lines[lineIdx] ?? "";
  const current = parseTaskLine(line, task.lineNumber, task.noteName, task.notePath);
  if (current?.text !== task.text || current.status !== task.status) {
    throw new Error(`"${task.noteName}" changed on disk; board refreshed, try again`);
  }

  let newLine: string;
  let newStatus: TaskStatus;

  switch (task.status) {
    case "todo":
      newLine = line.replace("[ ]", "[/]");
      newStatus = "in-progress";
      break;
    case "in-progress":
      newLine = line.replace(/\[[/\-]\]/, "[x]");
      newStatus = "done";
      break;
    case "done":
      newLine = line.replace(/\[[xX]\]/, "[ ]");
      newStatus = "todo";
      break;
  }

  lines[lineIdx] = newLine;
  fs.writeFileSync(task.notePath, lines.join("\n"), "utf-8");
  return newStatus;
}
