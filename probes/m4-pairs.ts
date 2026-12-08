// M4 check: through the real MCP tools, run the airline agent's change-seat task with each of its three personas.
// Prints each transcript, the judge's verdict, and the tokens and cost by who made the calls; saves each full run to
// probes/out/m4-<persona>.json. Keeps the agent computer.
// Run: npx tsx probes/m4-pairs.ts [repo] [persona ids…]
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { mkdirSync, writeFileSync } from "node:fs";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const repo = process.argv[2] ?? `${process.env.HOME}/dev/airline-agent`;
const env = Object.fromEntries(Object.entries(process.env).filter(([k, v]) => k !== "RUNTA_TOKEN" && v !== undefined)) as Record<string, string>;
const client = new Client({ name: "m4-check", version: "0" });
await client.connect(new StdioClientTransport({ command: "npx", args: ["tsx", new URL("../packages/mcp/src/server.ts", import.meta.url).pathname], env }));
const call = async (name: string, args: Record<string, unknown>) => {
  const r = (await client.callTool({ name, arguments: args }, undefined, { timeout: 1_800_000 })) as { content: Array<{ text: string }>; isError?: boolean };
  if (r.isError) throw new Error(`${name}: ${r.content[0].text}`);
  return r.content[0].text;
};
const usd = (n: number) => `$${n.toFixed(4)}`;

try {
  console.log("setup_agent_computer…");
  const setup = JSON.parse(await call("setup_agent_computer", { repo }));
  console.log(`  ${setup.agent_computer} ready`);
  const personas = process.argv.slice(3).length ? process.argv.slice(3) : ["calm-traveller", "angry-hinglish", "anxious-first-timer"];
  for (const persona of personas) {
    console.log(`\n═══ change-seat × ${persona} ═══`);
    const raw = await call("run_pair", { repo, task_id: "change-seat", persona_id: persona });
    const run = JSON.parse(raw);
    mkdirSync(new URL("./out/", import.meta.url), { recursive: true });
    writeFileSync(new URL(`./out/m4-${persona}.json`, import.meta.url), raw);
    for (const t of run.turns) console.log(`${t.role === "user" ? "USER " : t.role === "agent" ? "AGENT" : "  step"} ${t.text.replace(/\s+/g, " ").slice(0, 220)}`);
    console.log(`ended: ${run.end_reason}`);
    console.log(`VERDICT ${run.verdict.pass ? "PASS" : "FAIL"}${run.verdict.blame ? ` (blame: ${run.verdict.blame})` : ""}: ${run.verdict.reason}`);
    for (const q of run.verdict.evidence) console.log(`  evidence: "${q}"`);
    const c = run.costs;
    console.log(
      `tokens in/out · cost — agent ${c.agent.input}/${c.agent.output} ${usd(c.agent.usd)} | simulated user ${c.simulated_user.input}/${c.simulated_user.output} ${usd(c.simulated_user.usd)} | judge ${c.judge.input}/${c.judge.output} ${usd(c.judge.usd)}`,
    );
  }
} finally {
  await client.close();
}
