// M6: set up the playground computer for a repo through the real MCP, from the laptop, and print what it did.
// Run: npm run build && npx tsx probes/m6-playground.ts [repo]
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const repo = process.argv[2] ?? `${process.env.HOME}/dev/airline-agent-m5`;
const env = Object.fromEntries(Object.entries(process.env).filter(([k, v]) => k !== "RUNTA_TOKEN" && v !== undefined)) as Record<string, string>;
const client = new Client({ name: "m6-playground", version: "0" });
await client.connect(new StdioClientTransport({ command: "npx", args: ["tsx", new URL("../packages/mcp/src/server.ts", import.meta.url).pathname], env }));
try {
  const r = (await client.callTool({ name: "setup_playground_computer", arguments: { repo } }, undefined, { timeout: 1_800_000 })) as { content: Array<{ text: string }>; isError?: boolean };
  console.log(r.isError ? "FAILED" : "OK");
  console.log(r.content[0].text);
} finally {
  await client.close();
}
