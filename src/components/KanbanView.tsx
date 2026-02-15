import React from "react";
import { Box, Text } from "ink";
import type { KanbanBoard, KanbanTask, TaskStatus } from "../lib/kanban.js";
import { ACCENT, ACCENT_SECONDARY, ACCENT_TERTIARY, TEXT_MUTED, TEXT_DIM, TEXT_SECONDARY, SEPARATOR_THIN, repeat } from "../theme.js";

interface KanbanViewProps {
  board: KanbanBoard;
  selectedColumn: number; // 0=todo, 1=in-progress, 2=done
  selectedRow: number;
  width: number;
  height: number;
}

const COLUMN_COLORS: Record<TaskStatus, string> = {
  todo: ACCENT_SECONDARY,     // amber
  "in-progress": "#818cf8",   // indigo
  done: ACCENT_TERTIARY,      // teal
};

const COLUMN_ICONS: Record<TaskStatus, string> = {
  todo: "\u25CB",             // ○
  "in-progress": "\u25D4",   // ◔
  done: "\u25CF",             // ●
};

const COLUMN_LABELS: Record<TaskStatus, string> = {
  todo: "Todo",
  "in-progress": "In Progress",
  done: "Done",
};

function getColumnTasks(board: KanbanBoard, column: number): KanbanTask[] {
  switch (column) {
    case 0: return board.todo;
    case 1: return board.inProgress;
    case 2: return board.done;
    default: return [];
  }
}

function getColumnStatus(column: number): TaskStatus {
  switch (column) {
    case 0: return "todo";
    case 1: return "in-progress";
    case 2: return "done";
    default: return "todo";
  }
}

export function KanbanView({ board, selectedColumn, selectedRow, width, height }: KanbanViewProps) {
  const columnWidth = Math.floor((width - 6) / 3);
  const contentHeight = height - 4; // header + footer + separator + padding

  const totalTasks = board.todo.length + board.inProgress.length + board.done.length;

  return (
    <Box flexDirection="column" width={width} height={height}>
      {/* Header */}
      <Box paddingX={2} height={1} justifyContent="space-between">
        <Box>
          <Text color={ACCENT} bold>{"\u25A6"} </Text>
          <Text bold>Kanban Board</Text>
        </Box>
        <Text color={TEXT_DIM}>
          {totalTasks} tasks
        </Text>
      </Box>

      {/* Separator */}
      <Box paddingX={2} height={1}>
        <Text color={TEXT_DIM}>{repeat(SEPARATOR_THIN, Math.max(0, width - 4))}</Text>
      </Box>

      {/* Columns */}
      <Box paddingX={1} flexGrow={1}>
        {[0, 1, 2].map((colIdx) => {
          const status = getColumnStatus(colIdx);
          const tasks = getColumnTasks(board, colIdx);
          const isActiveCol = colIdx === selectedColumn;
          const color = COLUMN_COLORS[status];

          return (
            <Box key={colIdx} flexDirection="column" width={columnWidth} marginX={1}>
              {/* Column header */}
              <Box height={1}>
                <Text color={isActiveCol ? color : TEXT_MUTED} bold={isActiveCol}>
                  {COLUMN_ICONS[status]} {COLUMN_LABELS[status]} ({tasks.length})
                </Text>
              </Box>

              {/* Tasks */}
              <Box flexDirection="column" height={contentHeight}>
                {tasks.slice(0, contentHeight).map((task, rowIdx) => {
                  const isSelected = isActiveCol && rowIdx === selectedRow;
                  return (
                    <Box key={`${task.notePath}:${task.lineNumber}`} height={1}>
                      <Text
                        color={isSelected ? "#ffffff" : TEXT_SECONDARY}
                        backgroundColor={isSelected ? color : undefined}
                        bold={isSelected}
                      >
                        {" "}
                        {task.text.length > columnWidth - 4
                          ? task.text.slice(0, columnWidth - 5) + "\u2026"
                          : task.text}
                      </Text>
                      {isSelected && (
                        <Text color={TEXT_DIM}> {task.noteName}</Text>
                      )}
                    </Box>
                  );
                })}
                {tasks.length === 0 && (
                  <Text color={TEXT_DIM} italic> (empty)</Text>
                )}
              </Box>
            </Box>
          );
        })}
      </Box>

      {/* Footer */}
      <Box paddingX={2} height={1} justifyContent="space-between">
        <Text color={TEXT_DIM}>
          h/l:column  j/k:task  Enter:toggle  o:open  Esc
        </Text>
        <Text color={TEXT_DIM}>
          {selectedColumn === 0 ? "Todo" : selectedColumn === 1 ? "In Progress" : "Done"}
        </Text>
      </Box>
    </Box>
  );
}

export { getColumnTasks, getColumnStatus };
