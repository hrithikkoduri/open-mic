// M3 step 4 check: set up a real agent computer with the echo agent, hold a conversation through the harness,
// let the fake service answer with a real LLM through Runta's key swap, confirm the network is locked, and
// find the fake service's tokens in Runta's events. Always deletes the computer. Prints no secret values.
// Run: npm run build:harness && npx tsx probes/m3-agent-computer.ts
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Runta } from "@runta/runta-sdk";
import { AgentConfig, endpointsNeedingKeys } from "@open-mic/core";
import { checkLocked, HARNESS_PATH, HARNESS_SOCKET, runtaRest, setupAgentComputer, sh, type RuntimeLike } from "@open-mic/runta";
import { parse } from "yaml";

process.loadEnvFile(new URL("../.env", import.meta.url));
const runta = new Runta();
const { api, patchRuntime } = runtaRest({ token: process.env.RUNTA_TOKEN! });
const t0 = Date.now();
const log = (what: string, value?: unknown) =>
  console.log(`[t+${((Date.now() - t0) / 1000).toFixed(0)}s] ${what}${value === undefined ? "" : `: ${typeof value === "string" ? value : JSON.stringify(value)}`}`);

// A throwaway agent repo: the echo agent, its config, and a plan with one service brief.
const repo = mkdtempSync(join(tmpdir(), "open-mic-echo-repo-"));
copyFileSync(new URL("../packages/harness/test-agents/echo.mjs", import.meta.url), join(repo, "echo.mjs"));
const configYaml = `adapter: node echo.mjs
llm:
  - { name: openai, kind: openai, key_env: OPENAI_API_KEY }
services:
  - { name: orders, env: { ORDERS_API_URL: "http://127.0.0.1:7071/orders" } }
`;
writeFileSync(join(repo, "open-mic.yaml"), configYaml);
mkdirSync(join(repo, ".open-mic", "find-order"), { recursive: true });
writeFileSync(
  join(repo, ".open-mic", "find-order", "plan.yaml"),
  `version: 1
goals: [{ id: find-order, text: Finds an order }]
personas: [{ id: rushed, name: Rushed, clarity: vague, expertise: novice, patience: low, voice: short }]
services: [{ name: orders, about: "Order lookup for an online shop", reply_format: '{"id":"123","status":"shipped","eta":"2026-12-10"}' }]
tasks:
  - { id: where-is-my-order, title: Where is my order, goal_ids: [find-order], opening: Where is my order?, success_criteria: [Says it shipped], service_facts: { orders: "order 123 exists and shipped on 2026-12-05" } }
seed: 1
budget_usd: 1
simulator: { model: gpt-5.4-mini }
judge: { model: gpt-5.4-mini }
`,
);
execFileSync("git", ["init", "-q"], { cwd: repo });

const secret = (await runta.secrets.list()).find((s) => s.displayName === "OPENAI_API_KEY");
if (!secret) throw new Error("no OPENAI_API_KEY secret in the Runta account");
const name = `open-mic-m3-${Date.now().toString(36)}`;
let rt: RuntimeLike | undefined;
try {
  const result = await setupAgentComputer(
    {
      findOrCreate: async (n) => {
        const existing = (await runta.runtimes.list()).find((r) => r.name === n);
        rt = (existing ?? (await runta.runtimes.create(n, { vcpus: 2, memoryMib: 4096, timeoutMs: 600_000 }))) as unknown as RuntimeLike;
        return rt;
      },
      patchRuntime: (id, body) => patchRuntime(id, body),
      secretIds: { openai: secret.id },
      log: (s) => log(s),
    },
    {
      name,
      repoDir: repo,
      playground: "find-order",
      config: AgentConfig.parse(parse(configYaml)),
      endpoints: endpointsNeedingKeys(AgentConfig.parse(parse(configYaml)), "llm"),
      harnessBundle: new URL("../dist/open-mic-harness.mjs", import.meta.url).pathname,
    },
  );
  log("setup steps (seconds)", result.steps.map((s) => `${s.step}: ${s.seconds}`).join(" | "));

  const harness = async (op: string, body?: object) => JSON.parse((await sh(rt!, `node ${HARNESS_PATH} ${op} ${body ? `'${JSON.stringify(body)}'` : ""} --socket ${HARNESS_SOCKET}`, 200)).out);
  const { conversation_id } = await harness("start", { task_id: "where-is-my-order" });
  const env = await harness("send", { conversation_id, text: "env" });
  log("agent env", env.turn.messages[0].text);
  const order = await harness("send", { conversation_id, text: "order 123", timeout_s: 90 });
  log("agent → fake service → real LLM", order.turn.messages[0].text.slice(0, 200));
  const again = await harness("send", { conversation_id, text: "order 123" });
  log("same request again (should replay)", again.turn.messages[0].text.slice(0, 200));
  const stopped = await harness("stop", { conversation_id });
  log(
    "service calls",
    stopped.service_calls.map((c: { answered_by: string; status: number }) => `${c.answered_by} ${c.status}`),
  );
  log("network", await checkLocked(rt!, "api.openai.com"));

  const ids = new Set(stopped.service_calls.map((c: { provider_request_id?: string }) => c.provider_request_id).filter(Boolean));
  for (let i = 0; i < 12; i++) {
    const events = (
      await api<{ data: { events: Array<{ kind: string; payload: { provider_request_id?: string; model?: string; usage?: unknown } }> } }>("GET", `/v2/events?runtime_id=${rt!.id}&limit=50`)
    ).data.events;
    const mine = events.filter((e) => e.kind === "llm_usage" && ids.has(e.payload.provider_request_id ?? ""));
    if (mine.length) {
      log("fake service's tokens found in Runta's events by provider_request_id", { model: mine[0].payload.model, usage: mine[0].payload.usage });
      break;
    }
    if (i === 11) log("fake service's tokens NOT found in Runta's events after 60 s", [...ids]);
    await new Promise((r) => setTimeout(r, 5000));
  }
} finally {
  if (rt) await rt.delete();
  log("agent computer deleted");
}
