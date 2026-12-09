import { execFile } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harnessRequest } from "./client.ts";
import { startHarness, type Harness } from "./daemon.ts";

const echo = fileURLToPath(new URL("../test-agents/echo.mjs", import.meta.url));
// macOS limits socket paths to ~104 characters, so keep it short.
const socketPath = `/tmp/open-mic-test-${process.pid}.sock`;
const config = { adapter: `node ${echo}`, llm: [{ name: "openai", kind: "openai" as const, key_env: "OPENAI_API_KEY", models: [] }], services: [], env: {} };
let harness: Harness;

beforeAll(async () => {
  harness = await startHarness({ socketPath, repoDir: process.cwd(), config, baseEnv: { PATH: process.env.PATH } });
});
afterAll(() => harness.close());

describe("harness over its socket", () => {
  it("runs a whole conversation: start, send, stop", async () => {
    expect(await harnessRequest(socketPath, { op: "health" })).toEqual({ ok: true, conversations: 0 });
    const started = await harnessRequest(socketPath, { op: "start", task_id: "t1" });
    expect(started.ok).toBe(true);
    const id = (started as unknown as { conversation_id: string }).conversation_id;
    const sent = await harnessRequest(socketPath, { op: "send", conversation_id: id, text: "env" });
    expect(sent).toMatchObject({ ok: true, turn: { ended: "turn_end" } });
    expect((sent as unknown as { turn: { messages: unknown[] } }).turn.messages[0]).toEqual({ type: "agent", text: "task=t1 key=stub" });
    expect(await harnessRequest(socketPath, { op: "health" })).toEqual({ ok: true, conversations: 1 });
    expect(await harnessRequest(socketPath, { op: "stop", conversation_id: id })).toMatchObject({ ok: true, stopped: {} });
    expect(await harnessRequest(socketPath, { op: "health" })).toEqual({ ok: true, conversations: 0 });
  });

  it("answers a bad request or unknown conversation with an error, not a crash", async () => {
    expect(await harnessRequest(socketPath, { op: "send", conversation_id: "nope", text: "hi" })).toEqual({ ok: false, error: "no conversation nope" });
    expect(await harnessRequest(socketPath, { op: "start" } as never)).toMatchObject({ ok: false, error: expect.stringMatching(/bad request/) });
  });
});

describe("token waste over the socket", () => {
  it("reads the agent's saved requests where they are kept and sends back only the findings", async () => {
    const requestsFile = join(mkdtempSync(join(tmpdir(), "open-mic-req-")), "requests.jsonl");
    const system = "You are a careful agent. ".repeat(260);
    const body = (calls: number) =>
      JSON.stringify({ system, tools: [], messages: [{ role: "user", content: "hi" }, ...Array.from({ length: calls }, (_, i) => ({ role: "assistant", content: `step ${i}` }))] });
    writeFileSync(
      requestsFile,
      [0, 1, 2]
        .map((i) => JSON.stringify({ id: `r${i}`, at: "2026-12-09T10:00:00.000Z", host: "api.anthropic.com", path: "/v1/messages", api: "anthropic_messages", headers: {}, body: body(i) }))
        .join("\n") + "\n",
    );
    const sock = `/tmp/open-mic-waste-${process.pid}.sock`;
    const h = await startHarness({ socketPath: sock, repoDir: process.cwd(), config, baseEnv: { PATH: process.env.PATH }, requestsFile });
    try {
      const reply = await harnessRequest(sock, { op: "waste", conversations: [{ key: "t1 · p1", ids: ["r0", "r1", "r2", "gone"] }] });
      expect(reply).toMatchObject({ ok: true, report: { conversations: 1, calls: 3, findings: [{ kind: "nothing_cached", safe: true }] } });
      expect(JSON.stringify(reply)).not.toContain("You are a careful agent");
    } finally {
      await h.close();
    }
  });
});

describe("open-mic-harness command", () => {
  it("serves from a repo's open-mic.yaml and answers one-shot requests", async () => {
    const repo = mkdtempSync(join(tmpdir(), "open-mic-repo-"));
    writeFileSync(join(repo, "open-mic.yaml"), `adapter: node ${echo}\nllm:\n  - { name: openai, kind: openai, key_env: OPENAI_API_KEY }\n`);
    const sock = `/tmp/open-mic-cli-${process.pid}.sock`;
    const cli = fileURLToPath(new URL("./cli.ts", import.meta.url));
    const server = execFile("npx", ["tsx", cli, "serve", "--repo", repo, "--playground", "pg", "--socket", sock, "--fake-port", "0"]);
    try {
      const run = promisify(execFile);
      let health = "";
      for (let i = 0; i < 50 && !health; i++) {
        health = await run("npx", ["tsx", cli, "health", "--socket", sock]).then(
          (r) => r.stdout,
          () => "",
        );
        if (!health) await new Promise((r) => setTimeout(r, 200));
      }
      expect(JSON.parse(health)).toEqual({ ok: true, conversations: 0 });
      const { stdout } = await run("npx", ["tsx", cli, "start", '{"task_id":"t9"}', "--socket", sock]);
      const { conversation_id } = JSON.parse(stdout);
      const sent = JSON.parse((await run("npx", ["tsx", cli, "send", JSON.stringify({ conversation_id, text: "hi" }), "--socket", sock])).stdout);
      expect(sent.turn.messages[0]).toEqual({ type: "agent", text: "echo: hi" });
    } finally {
      server.kill("SIGTERM");
    }
  }, 30_000);
});

describe("harness llm request", () => {
  it("makes one LLM call for the runner and returns text, usage and request id", async () => {
    const sock = `/tmp/open-mic-llm-${process.pid}.sock`;
    const calls: unknown[] = [];
    const h = await startHarness({
      socketPath: sock,
      repoDir: process.cwd(),
      config,
      callLlm: async (req) => {
        calls.push(req);
        return { text: "where is my order??", provider_request_id: "req_sim", usage: { input_tokens: 50, output_tokens: 6, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } };
      },
    });
    try {
      const reply = await harnessRequest(sock, { op: "llm", model: "gpt-5.4-mini", instructions: "You are a customer.", input: [{ role: "user", content: "Start." }] });
      expect(reply).toMatchObject({ ok: true, result: { text: "where is my order??", provider_request_id: "req_sim" } });
      expect(calls[0]).toMatchObject({ model: "gpt-5.4-mini", max_output_tokens: 2000 });
    } finally {
      await h.close();
    }
  });
});
