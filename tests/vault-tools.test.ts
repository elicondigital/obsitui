import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { createToolContext, executeTool, VAULT_TOOLS, type ToolContext } from "../src/lib/ai/vault-tools.js";

let tmpDir: string;
let ctx: ToolContext;
beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tools-test-"));
  put("Projects/Apollo.md", "---\ntags: [project]\nstatus: active\n---\n# Apollo\nRocket work with [[Mara]].\n");
  put("People/Mara.md", "# Mara\nLeads propulsion. #person\n");
  put("Daily/2026-01-02.md", "Met [[Mara]] about the rocket. Missing: [[Ghost]]\n");
});
afterEach(() => { fs.rmSync(tmpDir, { recursive: true, force: true }); });

function put(rel: string, text: string) {
  const p = path.join(tmpDir, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
  ctx = createToolContext(tmpDir, []); // the context snapshots the vault
}
const disk = (rel: string) => fs.readFileSync(path.join(tmpDir, rel), "utf-8");
const run = (name: string, input: unknown) => executeTool(ctx, name, input);

describe("reading tools", () => {
  it("search ranks a title match first and shows matching lines", async () => {
    const { text } = await run("search_notes", { query: "mara propulsion" });
    expect(text.split("\n")[0]).toContain("People/Mara.md");
    expect(text).toContain("Leads propulsion");
  });
  it("search filters by tag and folder", async () => {
    const { text } = await run("search_notes", { query: "rocket", tag: "project" });
    expect(text).toContain("Projects/Apollo.md");
    expect(text).not.toContain("2026-01-02");
    expect((await run("search_notes", { query: "rocket", folder: "Daily" })).text).not.toContain("Apollo");
  });
  it("read_note returns raw text including frontmatter, by name or path", async () => {
    expect((await run("read_note", { note: "Apollo" })).text).toContain("status: active");
    expect((await run("read_note", { note: "Projects/Apollo.md" })).text).toContain("status: active");
  });
  it("read_note pages long notes and says where to continue", async () => {
    put("Long.md", Array.from({ length: 50 }, (_, i) => `line${i + 1}`).join("\n"));
    const { text } = await run("read_note", { note: "Long", offset: 11, limit: 10 });
    expect(text).toContain("line11\n");
    expect(text).not.toContain("line21");
    expect(text).toContain("offset 21");
  });
  it("note_links lists outgoing, unresolved and backlinks", async () => {
    const mara = (await run("note_links", { note: "Mara" })).text;
    expect(mara).toContain("Projects/Apollo.md");
    expect(mara).toContain("Daily/2026-01-02.md");
    expect((await run("note_links", { note: "2026-01-02" })).text).toMatch(/Ghost.*no such note/);
  });
  it("list_notes filters by folder and list_tags counts", async () => {
    expect((await run("list_notes", { folder: "People" })).text).not.toContain("Apollo");
    expect((await run("list_tags", {})).text).toContain("project (1)");
  });
});

describe("staging tools", () => {
  it("edit_note stages without writing and later reads see it", async () => {
    const r = await run("edit_note", { note: "Apollo", old_text: "status: active", new_text: "status: done" });
    expect(r.isError).toBe(false);
    expect(disk("Projects/Apollo.md")).toContain("status: active");
    expect((await run("read_note", { note: "Apollo" })).text).toContain("status: done");
    expect(ctx.changes).toHaveLength(1);
  });
  it("edit_note rejects missing and ambiguous text", async () => {
    put("Dup.md", "x\nx\n");
    expect(await run("edit_note", { note: "Dup", old_text: "x", new_text: "y" })).toMatchObject({ isError: true, text: expect.stringContaining("more than once") });
    expect(await run("edit_note", { note: "Dup", old_text: "nope", new_text: "y" })).toMatchObject({ isError: true, text: expect.stringContaining("not found") });
    expect(ctx.changes).toEqual([]);
  });
  it("inserts replacement text literally", async () => {
    await run("edit_note", { note: "Mara", old_text: "propulsion", new_text: "$& costs $1" });
    expect(ctx.changes[0]!.after).toContain("Leads $& costs $1.");
  });
  it("create_note makes a note other tools can find, but not over an existing one", async () => {
    await run("create_note", { path: "Projects/Zephyr", content: "windmill [[Mara]]" });
    expect((await run("search_notes", { query: "windmill" })).text).toContain("Projects/Zephyr.md");
    expect((await run("note_links", { note: "Mara" })).text).toContain("Zephyr");
    expect(await run("create_note", { path: "People/Mara.md", content: "x" })).toMatchObject({ isError: true });
    expect(await run("create_note", { path: "../evil", content: "x" })).toMatchObject({ isError: true });
  });
  it("move_note stages the move and every link update", async () => {
    await run("move_note", { note: "Mara", new_path: "People/Mara Voss.md" });
    expect(ctx.changes.map((c) => c.path).sort()).toEqual([
      "Daily/2026-01-02.md", "People/Mara Voss.md", "Projects/Apollo.md",
    ]);
    expect(ctx.changes.find((c) => c.path === "Projects/Apollo.md")!.after).toContain("[[Mara Voss]]");
    expect(disk("People/Mara.md")).toContain("propulsion");
  });
  it("delete_note stages a deletion", async () => {
    await run("delete_note", { note: "Mara" });
    expect(ctx.changes[0]).toMatchObject({ path: "People/Mara.md", after: null });
    expect(await run("read_note", { note: "Mara" })).toMatchObject({ isError: true });
  });
  it("reports bad input and unknown tools as errors instead of throwing", async () => {
    expect(await run("read_note", {})).toMatchObject({ isError: true });
    expect(await run("edit_note", { note: "Mara", old_text: 3, new_text: "x" })).toMatchObject({ isError: true });
    expect(await run("rm_rf", {})).toMatchObject({ isError: true });
  });
  it("handles every declared tool", async () => {
    for (const tool of VAULT_TOOLS) {
      expect((await run(tool.name, {})).text).not.toContain("Unknown tool");
    }
  });
});
