// setup_playground_computer, live through the MCP, then checks from outside: the progress page answers on its
// public link only with the token, tmux and the Claude launch script are in place. Prints the link with the token
// hidden. Run: npx tsx probes/playground-computer-live.ts [repo] [playground]
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { account, CLAUDE_LAUNCH, computerName, PINNED_FILE, sh, type RuntimeLike } from "@open-mic/runta";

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
  log("public link with token", `${page.status} ${(await page.text()).includes("<title>Open Mic</title>") ? "page served" : "unexpected body"}`);
  const state = await fetch(setup.progress_page.replace("/?t=", "/api/state?t="));
  log("public state", `${state.status} ${JSON.stringify(((await state.json()) as { playground: string; tasks: unknown[] }).tasks.length)} tasks`);
  log("public link without token", (await fetch(setup.progress_page.replace(/\?t=.*/, ""))).status);

  const rt = (await account().runta.runtimes.list(["running"])).find((x) => x.name === computerName("playground", { repo, name: playground })) as unknown as RuntimeLike;
  log("on the computer", (await sh(rt, `tmux -V; head -6 ${CLAUDE_LAUNCH} | tail -3; ls /root/.claude/projects/; systemctl is-active open-mic-progress`)).out.trim().split("\n").join(" | "));

  // The token there reaches only the agent computer.
  const fennec = (await account().runta.runtimes.list(["running", "suspended"])).find((x) => !x.name.startsWith("open-mic-"))?.id ?? "none";
  const code = (path: string) => `echo "${path.replace(/[0-9a-f-]{36}/, "<id>")} $(curl -s -o /dev/null -w '%{http_code}' -H 'Authorization: Bearer stub' https://api.runta.com${path})"`;
  const agentId = JSON.parse((await sh(rt, `cat ${PINNED_FILE}`)).out).id as string;
  log(
    "token from the playground computer",
    (await sh(rt, [code(`/v2/runtimes/${agentId}`), code(`/v2/runtimes/${fennec}`), code("/v2/runtimes"), code("/v2/secrets"), code("/v2/events")].join("; "))).out.trim().split("\n").join(" | "),
  );

  // Everything mode: Claude Code refuses --dangerously-skip-permissions as root unless IS_SANDBOX=1.
  const claude = (env: string) => `cd /tmp && ${env} timeout 60 claude --dangerously-skip-permissions -p hi < /dev/null 2>&1 | head -2 | tr '\\n' ' '`;
  log("Everything mode as root, without IS_SANDBOX", (await sh(rt, `bash -lc ${JSON.stringify(claude(""))}`, 90)).out.trim().slice(0, 200));
  log("Everything mode as root, with IS_SANDBOX=1", (await sh(rt, `bash -lc ${JSON.stringify(claude("IS_SANDBOX=1"))}`, 90)).out.trim().slice(0, 200));

  // Our MCP on the playground computer, under the narrowed token: setup_agent_computer uses every Runta call the
  // rounds need (find by id, keys, network rules, exec, upload).
  const rpc = [
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "probe", version: "0" } } },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "setup_agent_computer", arguments: { playground } } },
  ]
    .map((m) => JSON.stringify(m))
    .join("\n");
  // Requests go up as a file: quoting JSON through two shells is where this probe broke the first time.
  const local = join(mkdtempSync(join(tmpdir(), "open-mic-rpc-")), "rpc.jsonl");
  writeFileSync(local, `${rpc}\n`);
  await rt.files.upload(local, "/tmp/open-mic-rpc.jsonl");
  const run = "cd /work/* && (cat /tmp/open-mic-rpc.jsonl; sleep 240) | timeout 250 node /opt/open-mic/dist/open-mic-mcp.mjs | grep '\"id\":2'";
  const out = (await sh(rt, `bash -lc '${run.replace(/'/g, `'\\''`)}'`, 300)).out.trim();
  const result = JSON.parse(out) as { result: { content: Array<{ text: string }>; isError?: boolean } };
  log("setup_agent_computer from the playground computer", `${result.result.isError ? "FAILED" : "ok"}: ${result.result.content[0].text.replace(/\s+/g, " ").slice(0, 400)}`);
} finally {
  await client.close();
}
