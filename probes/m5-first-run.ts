// M5 step 7 on the plan Claude Code wrote: through our MCP, set up the agent computer, prove the adapter with
// scripted lines, then run the first core pair with the simulated user and judge. Keeps the agent computer.
// Run: npx tsx probes/m5-first-run.ts [repo]
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const repo = process.argv[2] ?? `${process.env.HOME}/dev/airline-agent-m5`;
const env = Object.fromEntries(Object.entries(process.env).filter(([k, v]) => k !== "RUNTA_TOKEN" && v !== undefined)) as Record<string, string>;
const client = new Client({ name: "m5-first-run", version: "0" });
await client.connect(new StdioClientTransport({ command: "npx", args: ["tsx", new URL("../packages/mcp/src/server.ts", import.meta.url).pathname], env }));
const call = async (name: string, args: Record<string, unknown>) => {
  const r = (await client.callTool({ name, arguments: args }, undefined, { timeout: 1_800_000 })) as { content: Array<{ text: string }>; isError?: boolean };
  if (r.isError) throw new Error(`${name}: ${r.content[0].text}`);
  return r.content[0].text;
};
try {
  const check = JSON.parse(await call("check_plan", { repo }));
  console.log(`check_plan ok: ${check.ok}; first core pair: ${check.core_pairs[0]}`);
  console.log("check_key:", JSON.parse(await call("check_key", { repo })).next);
  console.log("setup_agent_computer…");
  const setup = JSON.parse(await call("setup_agent_computer", { repo }));
  console.log(
    `  ${setup.agent_computer}: ${Object.entries(setup.steps_seconds)
      .map(([k, v]) => `${k} ${v}s`)
      .join(" | ")}`,
  );
  const [task_id, persona_id] = check.core_pairs[0].split(" × ");
  const tried = JSON.parse(await call("try_pair", { repo, task_id, lines: ["Hi, I want to change my seat", "It's LL0EZ6"], timeout_s: 180 }));
  console.log(`\ntry_pair (adapter check): ended ${tried.ended}; agent calls ${tried.agent.calls}`);
  for (const t of tried.transcript) console.log(`  ${t.role.padEnd(5)} ${t.text.replace(/\s+/g, " ").slice(0, 200)}`);
  console.log(`\nrun_pair ${task_id} × ${persona_id}`);
  const run = JSON.parse(await call("run_pair", { repo, task_id, persona_id }));
  for (const t of run.turns) console.log(`  ${t.role === "user" ? "USER " : t.role === "agent" ? "AGENT" : " step"} ${t.text.replace(/\s+/g, " ").slice(0, 220)}`);
  console.log(`ended: ${run.end_reason}`);
  console.log(`VERDICT ${run.verdict.pass ? "PASS" : "FAIL"}${run.verdict.blame ? ` (blame: ${run.verdict.blame})` : ""}: ${run.verdict.reason}`);
  for (const q of run.verdict.evidence) console.log(`  evidence: ${q}`);
  const c = run.costs;
  console.log(`cost: agent $${c.agent.usd.toFixed(4)} · simulated user $${c.simulated_user.usd.toFixed(4)} · judge $${c.judge.usd.toFixed(4)}`);
} finally {
  await client.close();
}
