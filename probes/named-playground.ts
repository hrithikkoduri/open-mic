// Named playgrounds, live: drive the real MCP server over stdio, as Claude Code does, for one playground.
// check_plan → setup_agent_computer → try_pair (2 turns). Keeps the computer.
// Run: npx tsx probes/named-playground.ts [repo] [playground]
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const repo = process.argv[2] ?? `${process.env.HOME}/dev/airline-agent-m5`;
const playground = process.argv[3];
const t0 = Date.now();
const log = (what: string, value?: unknown) => console.log(`[t+${((Date.now() - t0) / 1000).toFixed(0)}s] ${what}${value === undefined ? "" : `:\n${value}`}`);
const env = Object.fromEntries(Object.entries(process.env).filter(([k, v]) => k !== "RUNTA_TOKEN" && v !== undefined)) as Record<string, string>;
const client = new Client({ name: "named-playground", version: "0" });
await client.connect(new StdioClientTransport({ command: "npx", args: ["tsx", new URL("../packages/mcp/src/server.ts", import.meta.url).pathname], env }));
const call = async (name: string, args: Record<string, unknown>) => {
  const r = (await client.callTool({ name, arguments: { repo, ...(playground && { playground }), ...args } }, undefined, { timeout: 1_200_000 })) as {
    content: Array<{ text: string }>;
    isError?: boolean;
  };
  if (r.isError) throw new Error(`${name}: ${r.content[0].text}`);
  return r.content[0].text;
};
try {
  log("check_plan (ok, problems)", JSON.stringify((({ ok, problems }) => ({ ok, problems }))(JSON.parse(await call("check_plan", {})))));
  log("setup_agent_computer", await call("setup_agent_computer", {}));
  const pair = JSON.parse(await call("try_pair", { task_id: "seat-change-no-number", lines: ["Hi, can you move my seat to 12C?", "It's LL0EZ6, flight FLT-123."], timeout_s: 180 })) as {
    transcript: Array<{ role: string; text: string }>;
    ended: string;
    agent: unknown;
  };
  log("transcript", pair.transcript.map((t) => `${t.role.padEnd(5)} ${t.text.replace(/\s+/g, " ").slice(0, 160)}`).join("\n"));
  log("ended / agent tokens", JSON.stringify({ ended: pair.ended, agent: pair.agent }));
} finally {
  await client.close();
}
