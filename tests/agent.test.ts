import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as http from "node:http";
import * as path from "node:path";
import * as os from "node:os";
import type { AddressInfo } from "node:net";
import { createAgentSession, runAgentTurn, type AgentEvent, type AgentSession } from "../src/lib/ai/agent.js";
import { chat, type AIProviderConfig } from "../src/lib/ai/provider.js";

type Block = Record<string, unknown>;
type Reply = { blocks: Block[]; stop: string } | { status: number; body: string } | "hang" | "cut";

let tmpDir: string;
let server: http.Server;
let replies: Reply[];
let requests: Array<{ body: any; headers: http.IncomingHttpHeaders }>;
let config: AIProviderConfig;
let session: AgentSession;
let events: AgentEvent[];

/** A local server that speaks the Messages API streaming format. */
function streamReply(res: http.ServerResponse, reply: Exclude<Reply, "hang">) {
  if (reply !== "cut" && "status" in reply) {
    res.writeHead(reply.status, { "retry-after": "0" }).end(reply.body);
    return;
  }
  const send = (type: string, data: object) =>
    res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  res.writeHead(200, { "content-type": "text/event-stream" });
  send("message_start", { message: { content: [] } });
  if (reply === "cut") {
    send("content_block_start", { index: 0, content_block: { type: "text", text: "" } });
    send("content_block_delta", { index: 0, delta: { type: "text_delta", text: "par" } });
    res.end();
    return;
  }
  reply.blocks.forEach((block, index) => {
    const start: Block = { ...block };
    const deltas: Block[] = [];
    if (block.type === "text") {
      start.text = "";
      for (const ch of block.text as string) deltas.push({ type: "text_delta", text: ch });
    } else if (block.type === "tool_use") {
      start.input = {};
      const json = JSON.stringify(block.input);
      deltas.push({ type: "input_json_delta", partial_json: json.slice(0, 5) }, { type: "input_json_delta", partial_json: json.slice(5) });
    } else if (block.type === "thinking") {
      start.thinking = "";
      start.signature = "";
      deltas.push({ type: "signature_delta", signature: block.signature });
    }
    send("content_block_start", { index, content_block: start });
    for (const delta of deltas) send("content_block_delta", { index, delta });
    send("content_block_stop", { index });
  });
  send("message_delta", { delta: { stop_reason: reply.stop } });
  send("message_stop", {});
  res.end();
}

beforeEach(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-test-"));
  fs.writeFileSync(path.join(tmpDir, "A.md"), "status: open\n");
  replies = []; requests = []; events = [];
  session = createAgentSession();
  server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (d) => (raw += d));
    req.on("end", () => {
      requests.push({ body: JSON.parse(raw), headers: req.headers });
      const reply = replies.shift()!;
      if (reply !== "hang") streamReply(res, reply);
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  config = {
    chatProvider: "anthropic", embeddingProvider: "ollama", anthropicApiKey: "test-key",
    anthropicBaseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
  };
});
afterEach(() => {
  server.closeAllConnections();
  server.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

const turn = (text: string, signal?: AbortSignal) =>
  runAgentTurn({ vaultPath: tmpDir, config, session, text, signal, onEvent: (e) => events.push(e) });
const say = (text: string): Reply => ({ blocks: [{ type: "text", text }], stop: "end_turn" });
const thinking = { type: "thinking", thinking: "", signature: "sig" };
const editCall = { type: "tool_use", id: "t1", name: "edit_note", input: { note: "A", old_text: "open", new_text: "closed" } };

describe("runAgentTurn", () => {
  it("streams a plain answer", async () => {
    replies = [say("Hello")];
    await turn("hi");
    expect(events.filter((e) => e.type === "text").map((e) => (e as { text: string }).text).join("")).toBe("Hello");
    expect(requests[0]!.headers["x-api-key"]).toBe("test-key");
  });

  it("runs tools, returns all results together, and stages edits without writing", async () => {
    replies = [
      { blocks: [thinking, { type: "text", text: "Looking." }, editCall, { type: "tool_use", id: "t2", name: "read_note", input: { note: "Nope" } }], stop: "tool_use" },
      say("Done"),
    ];
    await turn("close it");
    const sent = requests[1]!.body.messages;
    expect(sent[1].content[0]).toEqual(thinking); // replayed untouched
    expect(sent[2].content.map((b: Block) => [b.type, b.tool_use_id, b.is_error ?? false])).toEqual([
      ["tool_result", "t1", false], ["tool_result", "t2", true],
    ]);
    expect(session.changes).toEqual([{ path: "A.md", before: "status: open\n", after: "status: closed\n" }]);
    expect(fs.readFileSync(path.join(tmpDir, "A.md"), "utf-8")).toBe("status: open\n");
    expect(events.some((e) => e.type === "tool")).toBe(true);
  });

  it("only ever appends to the history it sends", async () => {
    replies = [{ blocks: [editCall], stop: "tool_use" }, say("Done"), say("Again")];
    await turn("one");
    await turn("two");
    const [a, b, c] = requests.map((r) => r.body.messages);
    expect(b.slice(0, a.length)).toEqual(a);
    expect(c.slice(0, b.length)).toEqual(b);
    expect(requests[2]!.body.system).toEqual(requests[0]!.body.system);
  });

  it("tells the model what happened to its proposals on the next turn", async () => {
    replies = [say("ok"), say("ok")];
    session.notices.push("The user applied: A.md");
    await turn("next");
    expect(JSON.stringify(requests[0]!.body.messages[0])).toContain("The user applied: A.md");
    await turn("later");
    expect(JSON.stringify(requests[1]!.body.messages.at(-1))).not.toContain("applied");
  });

  it("can be cancelled and then continued", async () => {
    replies = ["hang", say("back")];
    const abort = new AbortController();
    setTimeout(() => abort.abort(), 50);
    await expect(turn("slow", abort.signal)).rejects.toThrow();
    await turn("again");
    expect(requests[1]!.body.messages.every((m: { role: string }) => m.role === "user")).toBe(true);
  });

  it("retries when overloaded", async () => {
    replies = [{ status: 529, body: "{}" }, say("ok")];
    await turn("hi");
    expect(requests).toHaveLength(2);
  });

  it("surfaces the API's error message without retrying a bad request", async () => {
    replies = [{ status: 400, body: JSON.stringify({ error: { message: "model not found" } }) }];
    await expect(turn("hi")).rejects.toThrow(/model not found/);
    expect(requests).toHaveLength(1);
  });

  it("fails rather than accepting a reply that was cut off", async () => {
    replies = ["cut"];
    await expect(turn("hi")).rejects.toThrow(/interrupted/);
    expect(session.history).toHaveLength(1);
  });

  it("does not run tool calls from a reply that hit the output limit", async () => {
    replies = [{ blocks: [editCall], stop: "max_tokens" }];
    await expect(turn("hi")).rejects.toThrow(/length limit/);
    expect(session.changes).toEqual([]);
  });

  it("drops a refused turn from the history", async () => {
    replies = [{ blocks: [], stop: "refusal" }];
    await expect(turn("hi")).rejects.toThrow(/declined/);
    expect(session.history).toEqual([]);
  });

  it("after a mid-reply fallback, ignores the first model's tool calls and thinking", async () => {
    const fallback = { type: "fallback", from: { model: "a" }, to: { model: "b" } };
    replies = [
      { blocks: [thinking, { type: "text", text: "x" }, editCall, fallback, { ...editCall, id: "t9", name: "list_tags", input: {} }], stop: "tool_use" },
      say("Done"),
    ];
    await turn("hi");
    const sent = requests[1]!.body.messages;
    expect(sent[1].content.map((b: Block) => b.type)).toEqual(["text", "fallback", "tool_use"]);
    expect(sent[2].content).toHaveLength(1);
    expect(session.changes).toEqual([]);
  });
});

describe("chat", () => {
  it("defaults to a current model and ignores thinking blocks", async () => {
    server.removeAllListeners("request");
    server.on("request", (req, res) => {
      let raw = "";
      req.on("data", (d) => (raw += d));
      req.on("end", () => {
        requests.push({ body: JSON.parse(raw), headers: req.headers });
        res.end(JSON.stringify({ content: [thinking, { type: "text", text: "hi" }] }));
      });
    });
    expect((await chat(config, [{ role: "user", content: "x" }])).content).toBe("hi");
    expect(requests[0]!.body.model).toBe("claude-opus-5-6");
  });
});
