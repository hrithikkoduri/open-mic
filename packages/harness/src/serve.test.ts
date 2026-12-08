import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { harnessRequest } from "./client.ts";
import type { Harness } from "./daemon.ts";
import type { ReplyWriter } from "./reply-writer.ts";
import { recordingsFile } from "@agent-playground/core";
import { serve } from "./serve.ts";

const echo = fileURLToPath(new URL("../test-agents/echo.mjs", import.meta.url));
let harness: Harness | undefined;
afterEach(() => harness?.close());

function agentRepo(fakePort: number) {
  const repo = mkdtempSync(join(tmpdir(), "apl-agent-"));
  writeFileSync(
    join(repo, "agent-playground.yaml"),
    [
      `adapter: node ${echo}`,
      "llm:",
      "  - { provider: openai, host: api.openai.com, env: OPENAI_API_KEY }",
      "services:",
      `  - { name: orders, env: { ORDERS_API_URL: "http://127.0.0.1:${fakePort}/orders" } }`,
    ].join("\n"),
  );
  mkdirSync(join(repo, ".agent-playground", "find-order"), { recursive: true });
  writeFileSync(
    join(repo, ".agent-playground", "find-order", "plan.yaml"),
    `version: 1
goals: [{ id: find-order, text: Finds an order from what the customer says }]
personas: [{ id: rushed, name: Rushed customer, clarity: vague, expertise: novice, patience: low, voice: short }]
services: [{ name: orders, about: Order lookup for a shop, reply_format: '{"id":"123","status":"shipped"}' }]
tasks:
  - id: where-is-my-order
    title: Where is my order
    goal_ids: [find-order]
    opening: Where is my order?
    success_criteria: [Tells the customer order 123 has shipped]
    service_facts: { orders: order 123 exists and has shipped }
seed: 1
budget_usd: 1
simulator: { model: gpt-5.4-mini }
judge: { model: gpt-5.4-mini }
`,
  );
  return repo;
}

describe("apl-harness serve: harness and fake service together", () => {
  it("answers the agent's outside-service call from the task's brief and reports the call on stop", async () => {
    const port = 17000 + (process.pid % 1000);
    const repo = agentRepo(port);
    const writer = vi.fn<ReplyWriter>(async () => ({ status: 200, body: { id: "123", status: "shipped" }, provider_request_id: "req_9" }));
    const socketPath = `/tmp/apl-serve-${process.pid}.sock`;
    harness = await serve({ repoDir: repo, playground: "find-order", socketPath, fakePort: port, writeReply: writer });

    const started = (await harnessRequest(socketPath, { op: "start", task_id: "where-is-my-order" })) as unknown as { conversation_id: string };
    const sent = (await harnessRequest(socketPath, { op: "send", conversation_id: started.conversation_id, text: "order 123" })) as unknown as { turn: { messages: Array<{ text?: string }> } };
    expect(sent.turn.messages[0].text).toBe('orders said 200: {"id":"123","status":"shipped"}');
    expect(writer.mock.calls[0][0].facts).toBe("order 123 exists and has shipped");

    const stopped = (await harnessRequest(socketPath, { op: "stop", conversation_id: started.conversation_id })) as unknown as { service_calls: unknown[] };
    expect(stopped.service_calls).toEqual([expect.objectContaining({ service: "orders", path: "/orders/123", answered_by: "llm", provider_request_id: "req_9" })]);
    expect(Object.keys(JSON.parse(readFileSync(recordingsFile(repo), "utf8")))).toHaveLength(1);
  });
});
