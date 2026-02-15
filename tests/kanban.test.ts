import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { parseTaskLine, buildKanbanBoard, toggleTaskStatus, type KanbanTask } from "../src/lib/kanban.js";
import type { VaultNote } from "../src/lib/vault.js";

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kanban-test-"));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function createNote(name: string, content: string): VaultNote {
  const filePath = path.join(tmpDir, `${name}.md`);
  fs.writeFileSync(filePath, content, "utf-8");
  return {
    path: filePath,
    relativePath: `${name}.md`,
    name,
    content,
  };
}

describe("parseTaskLine", () => {
  it("parses unchecked checkbox as todo", () => {
    const task = parseTaskLine("- [ ] Buy groceries", 1, "Tasks", "/tmp/Tasks.md");
    expect(task).not.toBeNull();
    expect(task!.status).toBe("todo");
    expect(task!.text).toBe("Buy groceries");
  });

  it("parses checked checkbox as done", () => {
    const task = parseTaskLine("- [x] Completed task", 5, "Tasks", "/tmp/Tasks.md");
    expect(task).not.toBeNull();
    expect(task!.status).toBe("done");
  });

  it("parses slash checkbox as in-progress", () => {
    const task = parseTaskLine("- [/] Working on this", 3, "Tasks", "/tmp/Tasks.md");
    expect(task).not.toBeNull();
    expect(task!.status).toBe("in-progress");
  });

  it("parses dash checkbox as in-progress", () => {
    const task = parseTaskLine("- [-] Also in progress", 3, "Tasks", "/tmp/Tasks.md");
    expect(task).not.toBeNull();
    expect(task!.status).toBe("in-progress");
  });

  it("handles indented checkboxes", () => {
    const task = parseTaskLine("    - [ ] Nested task", 7, "Tasks", "/tmp/Tasks.md");
    expect(task).not.toBeNull();
    expect(task!.text).toBe("Nested task");
  });

  it("returns null for non-checkbox lines", () => {
    expect(parseTaskLine("# Header", 1, "Tasks", "/tmp/Tasks.md")).toBeNull();
    expect(parseTaskLine("Some text", 2, "Tasks", "/tmp/Tasks.md")).toBeNull();
    expect(parseTaskLine("- Regular list item", 3, "Tasks", "/tmp/Tasks.md")).toBeNull();
  });
});

describe("buildKanbanBoard", () => {
  it("groups tasks by status", () => {
    const note = createNote("Tasks", `# Tasks

- [ ] Todo item
- [/] In progress item
- [x] Done item
- [ ] Another todo
`);

    const board = buildKanbanBoard([note]);
    expect(board.todo).toHaveLength(2);
    expect(board.inProgress).toHaveLength(1);
    expect(board.done).toHaveLength(1);
  });

  it("handles notes with no tasks", () => {
    const note = createNote("NoTasks", `# Just text\n\nNo checkboxes here.`);
    const board = buildKanbanBoard([note]);
    expect(board.todo).toHaveLength(0);
    expect(board.inProgress).toHaveLength(0);
    expect(board.done).toHaveLength(0);
  });

  it("collects tasks from multiple notes", () => {
    const note1 = createNote("A", "- [ ] Task from A");
    const note2 = createNote("B", "- [x] Task from B");
    const board = buildKanbanBoard([note1, note2]);
    expect(board.todo).toHaveLength(1);
    expect(board.done).toHaveLength(1);
    expect(board.todo[0]!.noteName).toBe("A");
    expect(board.done[0]!.noteName).toBe("B");
  });
});

describe("toggleTaskStatus", () => {
  it("toggles todo to in-progress", () => {
    const filePath = path.join(tmpDir, "toggle.md");
    fs.writeFileSync(filePath, "- [ ] My task\n", "utf-8");

    const task: KanbanTask = {
      text: "My task",
      status: "todo",
      noteName: "toggle",
      notePath: filePath,
      lineNumber: 1,
    };

    const newStatus = toggleTaskStatus(task);
    expect(newStatus).toBe("in-progress");
    const content = fs.readFileSync(filePath, "utf-8");
    expect(content).toContain("[/]");
  });

  it("toggles in-progress to done", () => {
    const filePath = path.join(tmpDir, "toggle.md");
    fs.writeFileSync(filePath, "- [/] My task\n", "utf-8");

    const task: KanbanTask = {
      text: "My task",
      status: "in-progress",
      noteName: "toggle",
      notePath: filePath,
      lineNumber: 1,
    };

    const newStatus = toggleTaskStatus(task);
    expect(newStatus).toBe("done");
    const content = fs.readFileSync(filePath, "utf-8");
    expect(content).toContain("[x]");
  });

  it("toggles done back to todo", () => {
    const filePath = path.join(tmpDir, "toggle.md");
    fs.writeFileSync(filePath, "- [x] My task\n", "utf-8");

    const task: KanbanTask = {
      text: "My task",
      status: "done",
      noteName: "toggle",
      notePath: filePath,
      lineNumber: 1,
    };

    const newStatus = toggleTaskStatus(task);
    expect(newStatus).toBe("todo");
    const content = fs.readFileSync(filePath, "utf-8");
    expect(content).toContain("[ ]");
  });
});
