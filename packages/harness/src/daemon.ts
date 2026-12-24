// The harness: a long-running process on the agent computer (started with systemd-run, SPEC §5.3).
// One JSON request per socket connection, one JSON response back.
import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { dirname } from "node:path";
import type { AgentConfig } from "@open-mic/core";
import { Conversation } from "./conversation.ts";
import { LLM_REQUESTS_FILE } from "./llm-proxy.ts";
import type { Relay } from "./relay.ts";
import { replay, savedRequests } from "./replay.ts";
import { findWaste } from "./waste.ts";
import { agentEnv } from "./env.ts";
import { llmCaller, type LlmCaller } from "./llm-call.ts";
import type { ActiveTask, FakeService } from "./fake-service.ts";
import type { z } from "zod";
import { HarnessRequest, type HarnessResponse } from "./requests.ts";

export interface HarnessOptions {
  socketPath: string;
  /** The agent's repo on the agent computer; the adapter runs here. */
  repoDir: string;
  config: Pick<AgentConfig, "adapter" | "llm" | "services" | "env">;
  baseEnv?: Record<string, string | undefined>;
  /** Answers the agent's outside-service calls; its call log comes back on stop. */
  fakeService?: FakeService;
  /** The briefs and facts for a task, read fresh from the plan at each start. */
  loadTask?: (taskId: string) => ActiveTask | undefined;
  /** Makes the runner's simulated-user and judge calls (default: OpenAI with a stub key, swapped by Runta). */
  callLlm?: LlmCaller;
  /** Where the pretend services' questions wait, when the user's coding agent plays them. */
  relay?: Relay;
  /** The counting proxy's saved requests, for the token-saving check's replay. */
  requestsFile?: string;
}

export interface Harness {
  server: Server;
  close(): Promise<void>;
}

export async function startHarness({
  socketPath,
  repoDir,
  config,
  baseEnv = process.env,
  fakeService,
  loadTask,
  callLlm = llmCaller({ kind: "openai" }),
  relay,
  requestsFile = LLM_REQUESTS_FILE,
}: HarnessOptions): Promise<Harness> {
  const conversations = new Map<string, Conversation>();

  async function handle(raw: string): Promise<HarnessResponse> {
    let request: z.infer<typeof HarnessRequest>;
    try {
      request = HarnessRequest.parse(JSON.parse(raw));
    } catch (err) {
      return { ok: false, error: `bad request: ${(err as Error).message}` };
    }
    switch (request.op) {
      case "health":
        return { ok: true, conversations: conversations.size };
      case "start": {
        const id = randomUUID();
        // Pairs run one at a time, so the fake service follows the latest conversation's task.
        fakeService?.setTask(loadTask?.(request.task_id) ?? { task_id: request.task_id, briefs: [], facts: {} });
        conversations.set(id, Conversation.start({ command: config.adapter, cwd: repoDir, env: agentEnv(config, request.task_id, baseEnv) }));
        return { ok: true, conversation_id: id };
      }
      case "send": {
        const c = conversations.get(request.conversation_id);
        if (!c) return { ok: false, error: `no conversation ${request.conversation_id}` };
        return { ok: true, turn: await c.send(request.text, request.timeout_s * 1000) };
      }
      case "stop": {
        const c = conversations.get(request.conversation_id);
        if (!c) return { ok: false, error: `no conversation ${request.conversation_id}` };
        conversations.delete(request.conversation_id);
        return { ok: true, stopped: await c.stop(), service_calls: fakeService?.calls() ?? [] };
      }
      case "asked":
        return { ok: true, asked: (await relay?.fetch(request.wait_s * 1000)) ?? [] };
      case "answer":
        return { ok: true, taken: relay?.answer(request.id, request.text === undefined ? { error: request.error ?? "no answer" } : { text: request.text }) ?? false };
      case "replay":
        return { ok: true, results: await replay(requestsFile, request.ids) };
      case "waste":
        return { ok: true, report: findWaste(savedRequests(requestsFile), request.conversations) };
      case "llm": {
        const { op: _, ...call } = request;
        try {
          return { ok: true, result: await callLlm(call) };
        } catch (err) {
          return { ok: false, error: (err as Error).message };
        }
      }
    }
  }

  mkdirSync(dirname(socketPath), { recursive: true });
  rmSync(socketPath, { force: true });
  const server = createServer((socket) => {
    let raw = "";
    socket.setEncoding("utf8");
    socket.on("data", async (chunk: string) => {
      raw += chunk;
      if (!raw.includes("\n")) return;
      const response = await handle(raw.slice(0, raw.indexOf("\n")));
      socket.end(JSON.stringify(response) + "\n");
    });
    socket.on("error", () => {});
  });
  await new Promise<void>((resolve, reject) => server.once("error", reject).listen(socketPath, resolve));

  return {
    server,
    async close() {
      await Promise.all([...conversations.values()].map((c) => c.stop()));
      conversations.clear();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await fakeService?.close();
      rmSync(socketPath, { force: true });
    },
  };
}
