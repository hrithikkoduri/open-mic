// apl: the user's terminal entry point (SPEC §5.4, §7). Secrets are typed here, hidden, never in chat.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { resolvePlayground } from "@agent-playground/core";
import { account, credentialsPath, findAgentComputer, harnessLink, keySecretName, keyStatus, readAgentConfig, readPlan, readPrices, saveRuntaToken } from "@agent-playground/runta";
import { Runta } from "@runta/runta-sdk";
import { connect, list } from "./connect.ts";
import { readHidden } from "./hidden-input.ts";
import { runRound } from "./round.ts";
import { bad, bold, ok, optional, table, tilde } from "./style.ts";

const PROVIDERS = ["openai", "anthropic"];
const commands: Record<string, string> = {
  setup: "plug Agent Playground into Claude Code: our MCP server and the skill (run again after an upgrade)",
  login: "save your Runta token on this computer (hidden input)",
  "key set <provider>": `store an LLM key as a Runta secret (hidden input); provider: ${PROVIDERS.join(" | ")}`,
  status: "check you're signed in and which LLM keys are stored (never shows values)",
  list: "your playgrounds: status, rounds, pass rates, budget; type to search, Enter to connect",
  "connect [playground]": "open Claude Code on a playground's playground computer (picks if there are several)",
  "link [playground]": "print a playground's progress page link (it holds the secret token)",
};
// Run by Agent Playground itself, never by you, so they stay out of the help:
//   apl runner --repo <dir> --playground <name> --round <n> [--max-pairs <k>] [--token-saving]   one round (start_round launches it)
//   apl progress-page --repo <dir> --playground <name> [--port <n>]   the progress page (setup runs it on the playground computer)
const usage = ["usage: apl <command>", "", ...Object.entries(commands).map(([c, d]) => `  ${c.padEnd(22)} ${d}`)].join("\n");

async function login() {
  const token = await readHidden("Runta token (from the Runta dashboard; not shown): ");
  if (!token) throw new Error("no token entered");
  const runtimes = await new Runta({ token }).runtimes.list(); // fails on a bad token
  saveRuntaToken(token);
  console.log(ok(`Signed in to Runta · ${runtimes.length} computer${runtimes.length === 1 ? "" : "s"} in your account`));
}

/** Ask the provider whether the key works before storing it (one cheap, free call: list models). */
async function testKey(provider: string, key: string): Promise<string | undefined> {
  const res =
    provider === "openai"
      ? await fetch("https://api.openai.com/v1/models", { headers: { authorization: `Bearer ${key}` } })
      : await fetch("https://api.anthropic.com/v1/models", { headers: { "x-api-key": key, "anthropic-version": "2023-06-01" } });
  if (res.ok) return undefined;
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
  return `${provider} rejected this key (${res.status}): ${(body.error?.message ?? res.statusText).replace(/\.+$/, "")}`;
}

async function keySet(provider: string | undefined) {
  if (!provider || !PROVIDERS.includes(provider)) throw new Error(`usage: apl key set <${PROVIDERS.join("|")}>`);
  const value = await readHidden(`${provider} API key (not shown): `);
  if (!value) throw new Error("no key entered");
  const problem = await testKey(provider, value);
  if (problem) throw new Error(`${problem}. Nothing was saved.`);
  console.log(ok(`${provider} accepted the key`));
  const secret = await account().runta.secrets.set(keySecretName(provider), value);
  console.log(ok(`Saved as Runta secret "${secret.displayName}"`));
  console.log("  It never goes inside the agent computer; Runta's gateway swaps it in.");
}

async function status() {
  const acct = account(); // throws "run apl login" when there's no token
  const runtimes = await acct.runta.runtimes.list(); // fails on a bad or revoked token
  const keys = await keyStatus(acct, PROVIDERS);
  const tokenFrom = process.env.RUNTA_TOKEN ? "from RUNTA_TOKEN" : tilde(credentialsPath());
  // OpenAI is always needed (fake service, simulated user, judge); Anthropic only for agents that use it.
  const keyRow = (provider: string, label: string, required: boolean): [string, string, string] =>
    keys[provider]
      ? [label, ok("stored"), `Runta secret ${keySecretName(provider)}`]
      : required
        ? [label, bad("missing"), `run: apl key set ${provider}`]
        : [label, optional("not set"), `only if your agent uses it: apl key set ${provider}`];
  console.log(`\n  ${bold("Agent Playground")}\n`);
  console.log(
    table([
      ["Runta", ok("signed in"), `${runtimes.length} computer${runtimes.length === 1 ? "" : "s"} · token ${tokenFrom}`],
      keyRow("openai", "OpenAI key", true),
      keyRow("anthropic", "Anthropic key", false),
    ]),
  );
  console.log("");
}

/**
 * This node by a name that survives upgrades: `node` on PATH when it is this same program (Homebrew's
 * /opt/homebrew/bin/node, not /opt/homebrew/Cellar/node/<version>/bin/node, which an upgrade deletes).
 */
function stableNode(): string {
  try {
    const onPath = execFileSync("sh", ["-c", "command -v node"], { encoding: "utf8" }).trim();
    if (onPath && realpathSync(onPath) === realpathSync(process.execPath)) return onPath;
  } catch {
    // no node on PATH: fall back to this one
  }
  return process.execPath;
}

/**
 * Plugs Agent Playground into Claude Code: our MCP server (user scope, so every repo sees it) and the skill.
 * The MCP command is absolute (this node, this install's apl-mcp.mjs) because the Claude desktop app may not
 * have your shell's PATH. Safe to run again: after an upgrade it points the MCP at the new files.
 */
async function setup() {
  const mcp = fileURLToPath(new URL("./apl-mcp.mjs", import.meta.url));
  const skill = fileURLToPath(new URL("../skills/agent-playground/SKILL.md", import.meta.url));
  for (const f of [mcp, skill]) if (!existsSync(f)) throw new Error(`${f} is missing: apl setup runs from an installed or built apl (npm run build)`);

  const add = ["mcp", "add", "-s", "user", "agent-playground", "--", stableNode(), mcp];
  try {
    execFileSync("claude", ["--version"], { stdio: "ignore" });
  } catch {
    console.log(bad("Agent Playground runs inside Claude Code, and it isn't installed here (no claude command)."));
    console.log(`  Install it from ${bold("https://claude.com/claude-code")}, then run ${bold("apl setup")} again.\n`);
    process.exitCode = 1;
    return;
  }
  try {
    execFileSync("claude", ["mcp", "remove", "-s", "user", "agent-playground"], { stdio: "ignore" });
  } catch {
    // not added yet
  }
  try {
    execFileSync("claude", add, { stdio: ["ignore", "ignore", "pipe"] });
  } catch (err) {
    console.log(bad(`Claude Code couldn't add the MCP server: ${String((err as { stderr?: Buffer }).stderr ?? err).trim()}`));
    console.log(`  Add it yourself:\n  claude ${add.map((a) => (a.includes(" ") ? JSON.stringify(a) : a)).join(" ")}\n`);
    process.exitCode = 1;
    return;
  }
  console.log(ok("Added the agent-playground MCP server to Claude Code (all your repos)"));

  const dir = `${homedir()}/.claude/skills/agent-playground`;
  mkdirSync(dir, { recursive: true });
  copyFileSync(skill, `${dir}/SKILL.md`);
  console.log(ok(`Installed the Agent Playground skill to ${tilde(dir)}/SKILL.md`));
  console.log(`\n  Open Claude Code in your agent's repo and say ${bold('"audit my agent in agent playground"')} (no account needed)`);
  console.log(`  or ${bold('"test my agent in agent playground"')} (needs ${bold("apl login")} first).\n`);
}

/** One round in this process; start_round launches it in the background and round_status reads its progress. */
async function runner() {
  const { values } = parseArgs({
    args: process.argv.slice(3),
    options: { repo: { type: "string" }, playground: { type: "string" }, round: { type: "string" }, "max-pairs": { type: "string" }, "token-saving": { type: "boolean" } },
  });
  if (!values.repo || !values.playground || !values.round) throw new Error("usage: apl runner --repo <dir> --playground <name> --round <n> [--max-pairs <k>]");
  const pg = resolvePlayground(values.repo, values.playground);
  const acct = account();
  const rt = await findAgentComputer(acct, pg);
  if (!rt) throw new Error(`no agent computer for playground ${pg.name}: run setup_agent_computer first`);
  const state = await runRound({
    playground: pg,
    round: Number(values.round),
    plan: readPlan(pg),
    prices: readPrices(values.repo),
    link: harnessLink(rt, readAgentConfig(values.repo), acct.rest.patchRuntime),
    ...(values["max-pairs"] && { max_pairs: Number(values["max-pairs"]) }),
    ...(values["token-saving"] && { token_saving: true }),
  });
  const r = state.rounds.find((x) => x.n === Number(values.round))!;
  console.log(`round ${r.n} ${r.status}: core ${r.core_pass_rate ?? "-"}, fresh ${r.fresh_pass_rate ?? "-"}, $${r.usd.toFixed(4)}`);
}

/** The progress page link: read on the playground computer itself, or fetched from it when run on the laptop. */
async function link(playground: string | undefined) {
  const { localProgressLink, remoteProgressLink } = await import("@agent-playground/runta");
  const local = localProgressLink();
  const found = local && (!playground || playground === local.playground) ? local : await remoteProgressLink(account(), resolvePlayground(process.cwd(), playground));
  console.log(`\n  ${bold(`Progress page · ${found.playground}`)}\n  ${found.url}\n\n  The link holds a secret token: share it only with people who should see this playground.\n`);
}

/** Serves the progress page until stopped; setup runs it under systemd on the playground computer. */
async function progressPage() {
  const { localProgressLink, PROGRESS_PORT } = await import("@agent-playground/runta");
  const { startProgressServer } = await import("./progress-server.ts");
  const { values } = parseArgs({ args: process.argv.slice(3), options: { repo: { type: "string" }, playground: { type: "string" }, port: { type: "string" } } });
  if (!values.repo || !values.playground) throw new Error("usage: apl progress-page --repo <dir> --playground <name> [--port <n>]");
  const saved = localProgressLink();
  if (!saved) throw new Error("no progress page token on this computer: run setup_playground_computer");
  const server = await startProgressServer({ playground: resolvePlayground(values.repo, values.playground), token: saved.token, port: Number(values.port ?? PROGRESS_PORT) });
  console.log(`progress page for ${values.playground} on port ${server.port}`);
}

const [command, sub, arg] = process.argv.slice(2);
try {
  if (command === "login") await login();
  else if (command === "status") await status();
  else if (command === "setup") await setup();
  else if (command === "runner") await runner();
  else if (command === "connect") await connect(sub);
  else if (command === "list") await list();
  else if (command === "link") await link(sub);
  else if (command === "progress-page") await progressPage();
  else if (command === "key" && sub === "set") await keySet(arg);
  else if (!command) console.log(usage);
  else {
    console.error(`apl ${command}: not built yet\n\n${usage}`);
    process.exitCode = 1;
  }
} catch (err) {
  console.error(bad(`apl: ${(err as Error).message}`));
  process.exitCode = 1;
}
