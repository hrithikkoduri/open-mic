// apl: the user's terminal entry point (SPEC §5.4, §7). Secrets are typed here, hidden, never in chat.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { resolvePlayground } from "@agent-playground/core";
import { account, credentialsPath, findAgentComputer, harnessLink, keySecretName, keyStatus, readAgentConfig, readPlan, readPrices, saveRuntaToken } from "@agent-playground/runta";
import { Runta } from "@runta/runta-sdk";
import { claudeCodeProblem, claudeInstalled, installPlugin } from "./claude-setup.ts";
import { connect, list } from "./connect.ts";
import { askForKey, KEY_PAGES, keyScreen, providerName, RUNTA_DASHBOARD, runtaScreen } from "./onboarding.ts";
import { runRound } from "./round.ts";
import { bad, bold, link as linkText, next, ok, optional, spin, table, tilde } from "./style.ts";

const PROVIDERS = ["openai", "anthropic"];
const commands: Record<string, string> = {
  setup: "add Agent Playground to Claude Code (run again after an upgrade)",
  login: "sign in to Runta: walks you through making an account and an API key (hidden input)",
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
  console.log(runtaScreen(tilde(credentialsPath())));
  let computers = 0;
  const token = await askForKey("Runta API key", RUNTA_DASHBOARD, "Checking with Runta…", async (value) => {
    if (!value.startsWith("rt")) return "That doesn't look like a Runta API key (they start with rt).";
    try {
      computers = (await new Runta({ token: value }).runtimes.list()).length;
      return undefined;
    } catch (err) {
      return `Runta didn't accept that key (${(err as Error).message}). Copy all of it from Settings → Runta API Keys.`;
    }
  });
  saveRuntaToken(token);
  console.log(`  ${ok(`Signed in to Runta · ${computers} computer${computers === 1 ? "" : "s"} in your account`)}`);
  const keys = await spin("Checking your stored keys…", () => keyStatus(account(), ["openai"]));
  console.log(keys.openai ? next("Your OpenAI key is already stored. Go back to Claude Code and say you're signed in.") : next(linkText("apl key set openai")));
}

/** Ask the provider whether the key works before storing it (one cheap, free call: list models). */
async function testKey(provider: string, key: string): Promise<string | undefined> {
  const res =
    provider === "openai"
      ? await fetch("https://api.openai.com/v1/models", { headers: { authorization: `Bearer ${key}` } })
      : await fetch("https://api.anthropic.com/v1/models", { headers: { "x-api-key": key, "anthropic-version": "2023-06-01" } });
  if (res.ok) return undefined;
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
  return `${provider === "openai" ? "OpenAI" : "Anthropic"} rejected this key (${res.status}): ${(body.error?.message ?? res.statusText).replace(/\.+$/, "")}`;
}

async function keySet(provider: string | undefined) {
  if (!provider || !PROVIDERS.includes(provider)) throw new Error(`usage: apl key set <${PROVIDERS.join("|")}>`);
  let acct;
  try {
    acct = account();
  } catch {
    throw new Error(`sign in to Runta first: run ${bold("apl login")}. Your key is stored in your Runta account.`);
  }
  const name = providerName(provider);
  console.log(keyScreen(provider));
  const value = await askForKey(`${name} API key`, KEY_PAGES[provider], `Checking with ${name}…`, async (v) => {
    const problem = await testKey(provider, v);
    return problem ? `${problem}.` : undefined;
  });
  console.log(`  ${ok(`${name} accepted the key`)}`);
  const secret = await spin("Saving to your Runta account…", () => acct.runta.secrets.set(keySecretName(provider), value));
  console.log(`  ${ok(`Saved in your Runta account as the secret "${secret.displayName}"`)}`);
  console.log(next("Go back to Claude Code and say the key is stored."));
}

async function status() {
  const problem = await claudeCodeProblem(packageRoot());
  const claudeRow: [string, string, string] = problem ? ["Claude Code", bad("not ready"), `${problem}: run apl setup`] : ["Claude Code", ok("ready"), "Agent Playground plugin on, tools answer"];
  let acct;
  try {
    acct = account();
  } catch {
    console.log(`\n  ${bold(`Agent Playground ${version()}`)}\n`);
    console.log(table([claudeRow, ["Runta", bad("not signed in"), "run: apl login"]]));
    console.log("");
    return;
  }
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
  console.log(`\n  ${bold(`Agent Playground ${version()}`)}\n`);
  console.log(
    table([
      claudeRow,
      ["Runta", ok("signed in"), `${runtimes.length} computer${runtimes.length === 1 ? "" : "s"} · token ${tokenFrom}`],
      keyRow("openai", "OpenAI key", true),
      keyRow("anthropic", "Anthropic key", false),
    ]),
  );
  console.log("");
}

/** The installed package: dist/apl.mjs's parent, which is also the Claude Code plugin. */
const packageRoot = () => fileURLToPath(new URL("../", import.meta.url));
/** This install's version, from its package.json. */
const version = (): string => (JSON.parse(readFileSync(fileURLToPath(new URL("../package.json", import.meta.url)), "utf8")) as { version: string }).version;

/** Adds Agent Playground to Claude Code as a plugin (the MCP server and the skill), then checks Claude Code has it. Safe to run again after an upgrade. */
async function setup() {
  if (!claudeInstalled()) {
    console.log(bad("Agent Playground runs inside Claude Code, and it isn't installed here (no claude command)."));
    console.log(`  Install it from ${bold("https://claude.com/claude-code")}, then run ${bold("apl setup")} again.\n`);
    process.exitCode = 1;
    return;
  }
  installPlugin(packageRoot());
  const problem = await claudeCodeProblem(packageRoot());
  if (problem) {
    console.log(bad(`Installed, but the check failed: ${problem}.`));
    console.log(`  Run ${bold("apl setup")} again; if it fails the same way, that line is the error to report.\n`);
    process.exitCode = 1;
    return;
  }
  console.log(ok(`Added Agent Playground ${version()} to Claude Code, and checked it: the plugin is on and its tools answer`));
  console.log(`\n  Start a new Claude Code session in your agent's repo (terminal or desktop app) and say`);
  console.log(`  ${bold('"audit my agent in agent playground"')} (no account needed) or ${bold('"test my agent in agent playground"')}.\n`);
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
