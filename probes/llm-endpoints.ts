// LLM endpoints, live (SPEC §5.1): a repo whose agent-playground.yaml uses the endpoint format, through the real MCP server:
// Run: npx tsx probes/llm-endpoints.ts <repo> [--playground-computer]   (needs its keys stored: apl keys)
// check_plan → check_key → setup_agent_computer → try_pair → run_pair through the real MCP server.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
const repo = process.argv[2];
const t0 = Date.now();
const log = (what: string, value?: unknown) => console.log(`[t+${((Date.now() - t0) / 1000).toFixed(0)}s] ${what}${value === undefined ? "" : `:\n${value}`}`);
const client = new Client({ name: "e2e-endpoints", version: "0" });
await client.connect(new StdioClientTransport({ command: "npx", args: ["tsx", new URL("../packages/mcp/src/server.ts", import.meta.url).pathname], env: process.env as Record<string, string> }));
const call = async (name: string, args: Record<string, unknown>) => {
  const r = (await client.callTool({ name, arguments: { repo, ...args } }, undefined, { timeout: 1_500_000 })) as { content: Array<{ text: string }>; isError?: boolean };
  if (r.isError) throw new Error(`${name}: ${r.content[0].text}`);
  return r.content[0].text;
};
try {
  log("check_plan", JSON.stringify((({ ok, problems }) => ({ ok, problems }))(JSON.parse(await call("check_plan", {})))));
  log("check_key", await call("check_key", {}));
  const setup = JSON.parse(await call("setup_agent_computer", {}));
  log("setup", JSON.stringify({ ok: setup.ok ?? !setup.error, steps: setup.steps?.length, error: setup.error }));
  const pair = JSON.parse(await call("try_pair", { task_id: "seat-change-no-number", lines: ["Hi, can you move my seat to 12C?", "It's LL0EZ6, flight FLT-123."], timeout_s: 180 }));
  log("try_pair", pair.transcript.map((t: { role: string; text: string }) => `${t.role.padEnd(5)} ${t.text.replace(/\s+/g, " ").slice(0, 140)}`).join("\n"));
  const run = JSON.parse(await call("run_pair", { task_id: "seat-change-no-number", persona_id: "calm-clear", max_turns: 6 }));
  log("run_pair verdict", JSON.stringify({ verdict: run.verdict?.pass ?? run.verdict, blame: run.verdict?.blame, turns: run.transcript?.length, cost: run.cost ?? run.costs }).slice(0, 600));
  if (process.argv.includes("--playground-computer")) {
    const pc = JSON.parse(await call("setup_playground_computer", {}));
    log("setup_playground_computer", JSON.stringify({ ok: !pc.error, name: pc.name, steps: pc.steps?.map((s: { step: string; seconds: number }) => `${s.step}: ${s.seconds}s`), github: pc.github, progress_page: pc.progress_page ? "set" : undefined, error: pc.error }, null, 1));
  }
} finally {
  await client.close();
}
