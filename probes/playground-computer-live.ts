// setup_playground_computer, live through the MCP, then checks from outside: the progress page answers on its
// public link only with the token, tmux and the Claude launch script are in place. Prints the link with the token
// hidden. Run: npx tsx probes/playground-computer-live.ts [repo] [playground]
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { account, CLAUDE_LAUNCH, computerName, sh, type RuntimeLike } from "@agent-playground/runta";

const repo = process.argv[2] ?? `${process.env.HOME}/dev/airline-agent-m5`;
const playground = process.argv[3] ?? "wrong-booking";
const t0 = Date.now();
const log = (what: string, value?: unknown) =>
  console.log(`[t+${((Date.now() - t0) / 1000).toFixed(0)}s] ${what}${value === undefined ? "" : `: ${typeof value === "string" ? value : JSON.stringify(value)}`}`);
const hide = (s: string) => s.replace(/t=[\w-]+/g, "t=<token>");
const env = Object.fromEntries(Object.entries(process.env).filter(([k, v]) => k !== "RUNTA_TOKEN" && v !== undefined)) as Record<string, string>;
const client = new Client({ name: "playground-computer-live", version: "0" });
await client.connect(new StdioClientTransport({ command: "npx", args: ["tsx", new URL("../packages/mcp/src/server.ts", import.meta.url).pathname], env }));
try {
  const r = (await client.callTool({ name: "setup_playground_computer", arguments: { repo, playground } }, undefined, { timeout: 1_800_000 })) as {
    content: Array<{ text: string }>;
    isError?: boolean;
  };
  if (r.isError) throw new Error(r.content[0].text);
  const setup = JSON.parse(r.content[0].text) as { progress_page: string; steps: Array<{ step: string; seconds: number }>; conversation_carried?: string; next: string };
  log("steps (seconds)", Object.fromEntries(setup.steps.map((s) => [s.step, s.seconds])));
  log("progress page", hide(setup.progress_page));
  log("conversation carried", setup.conversation_carried ?? "none");
  log("next", setup.next);

  const page = await fetch(setup.progress_page);
  log("public link with token", `${page.status} ${(await page.text()).includes("<title>Agent Playground</title>") ? "page served" : "unexpected body"}`);
  const state = await fetch(setup.progress_page.replace("/?t=", "/api/state?t="));
  log("public state", `${state.status} ${JSON.stringify(((await state.json()) as { playground: string; tasks: unknown[] }).tasks.length)} tasks`);
  log("public link without token", (await fetch(setup.progress_page.replace(/\?t=.*/, ""))).status);

  const rt = (await account().runta.runtimes.list(["running"])).find((x) => x.name === computerName("playground", { repo, name: playground })) as unknown as RuntimeLike;
  log("on the computer", (await sh(rt, `tmux -V; head -6 ${CLAUDE_LAUNCH} | tail -3; ls /root/.claude/projects/; systemctl is-active apl-progress`)).out.trim().split("\n").join(" | "));
} finally {
  await client.close();
}
