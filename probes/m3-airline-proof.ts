// M3 proof: drive the real MCP server over stdio, as Claude Code does, against the airline agent.
// check_key → setup_agent_computer → try_pair (3 turns), then check the network from inside. Keeps the computer.
// Run: npx tsx probes/m3-airline-proof.ts [repo]
import { resolvePlayground } from "@agent-playground/core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { account, checkLocked, findAgentComputer } from "@agent-playground/runta";

const repo = process.argv[2] ?? `${process.env.HOME}/dev/airline-agent`;
const t0 = Date.now();
const log = (what: string, value?: unknown) =>
  console.log(`[t+${((Date.now() - t0) / 1000).toFixed(0)}s] ${what}${value === undefined ? "" : `:\n${typeof value === "string" ? value : JSON.stringify(value, null, 2)}`}`);
const env = Object.fromEntries(Object.entries(process.env).filter(([k, v]) => k !== "RUNTA_TOKEN" && v !== undefined)) as Record<string, string>;
const client = new Client({ name: "m3-proof", version: "0" });
await client.connect(new StdioClientTransport({ command: "npx", args: ["tsx", new URL("../packages/mcp/src/server.ts", import.meta.url).pathname], env }));
const call = async (name: string, args: Record<string, unknown>) => {
  const r = (await client.callTool({ name, arguments: args }, undefined, { timeout: 1_200_000 })) as { content: Array<{ text: string }>; isError?: boolean };
  if (r.isError) throw new Error(`${name}: ${r.content[0].text}`);
  return r.content[0].text;
};
try {
  log("check_key", await call("check_key", { repo }));
  log("setup_agent_computer", await call("setup_agent_computer", { repo }));
  const pair = JSON.parse(
    await call("try_pair", { repo, task_id: "change-seat", lines: ["Hi, I need to change my seat", "Confirmation LL0EZ6, flight PA441", "Can I get a window seat, 23A please?"], timeout_s: 180 }),
  );
  log("transcript", pair.transcript.map((t: { role: string; text: string }) => `${t.role.padEnd(5)} ${t.text.replace(/\s+/g, " ").slice(0, 160)}`).join("\n"));
  log("ended / agent tokens (our proxy) / fake service / Runta cross-check / unplaced", {
    ended: pair.ended,
    agent: pair.agent,
    fake_service: pair.fake_service,
    runta_cross_check: pair.runta_cross_check,
    unplaced: pair.unplaced,
  });
  const rt = await findAgentComputer(account(), resolvePlayground(repo));
  log("network from inside the agent computer", await checkLocked(rt!, "api.openai.com"));
} finally {
  await client.close();
}
