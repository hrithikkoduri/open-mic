// apl: the user's terminal entry point (SPEC §5.4, §7). Secrets are typed here, hidden, never in chat.
import { parseArgs } from "node:util";
import { resolvePlayground } from "@agent-playground/core";
import { account, credentialsPath, findAgentComputer, harnessLink, keySecretName, keyStatus, readAgentConfig, readPlan, readPrices, saveRuntaToken } from "@agent-playground/runta";
import { Runta } from "@runta/runta-sdk";
import { readHidden } from "./hidden-input.ts";
import { runRound } from "./round.ts";
import { bad, bold, ok, optional, table, tilde } from "./style.ts";

const PROVIDERS = ["openai", "anthropic"];
const commands: Record<string, string> = {
  login: "save your Runta token on this computer (hidden input)",
  status: "check you're signed in and which LLM keys are stored (never shows values)",
  "install-skill": "add the Agent Playground skill to your Claude Code (~/.claude/skills/agent-playground)",
  "connect [playground]": "open Claude Code on a playground's playground computer (run in the repo)",
  "key set <provider>": `store an LLM key as a Runta secret (hidden input); provider: ${PROVIDERS.join(" | ")}`,
  "runner --repo <dir> --playground <name> --round <n> [--max-pairs <k>]": "run one round (start_round launches it for you)",
  "link [playground]": "print a playground's progress page link (it holds the secret token)",
  "progress-page --repo <dir> --playground <name>": "serve the progress page (setup starts it on the playground computer)",
};
const usage = ["usage: apl <command>", "", ...Object.entries(commands).map(([c, d]) => `  ${c.padEnd(48)} ${d}`)].join("\n");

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

/** Copies skills/agent-playground/SKILL.md (shipped next to dist/) into the user's Claude Code skills folder. */
async function installSkill() {
  const { copyFileSync, mkdirSync, existsSync } = await import("node:fs");
  const { homedir } = await import("node:os");
  const { fileURLToPath } = await import("node:url");
  const source = fileURLToPath(new URL("../skills/agent-playground/SKILL.md", import.meta.url));
  if (!existsSync(source)) throw new Error(`skill file not found at ${source}`);
  const dir = `${homedir()}/.claude/skills/agent-playground`;
  mkdirSync(dir, { recursive: true });
  copyFileSync(source, `${dir}/SKILL.md`);
  console.log(ok(`Installed the Agent Playground skill to ${tilde(dir)}/SKILL.md`));
  console.log("  Claude Code loads it in new sessions.");
}

/**
 * Opens Claude Code on the playground computer, in the agent's repo there. The first time, it makes an SSH key
 * just for Agent Playground (~/.config/agent-playground/ssh_ed25519) and registers it with the user's Runta
 * account; their own ~/.ssh keys are never used.
 */
async function connect(playground: string | undefined) {
  const { execFileSync, spawnSync } = await import("node:child_process");
  const { existsSync, readFileSync } = await import("node:fs");
  const { CLAUDE_LAUNCH, configDir, computerName, loadRuntaToken, playgroundRepoPath, TMUX_SESSION } = await import("@agent-playground/runta");
  const pg = resolvePlayground(process.cwd(), playground);
  const repo = pg.repo;
  const name = computerName("playground", pg);
  const rt = (await account().runta.runtimes.list(["running", "suspended", "paused"])).find((r) => r.name === name);
  if (!rt) throw new Error(`no playground computer for playground ${pg.name} (${name}): ask Claude Code to run setup_playground_computer first`);
  const env = { ...process.env, RUNTA_TOKEN: loadRuntaToken() };
  const key = `${configDir()}/ssh_ed25519`;
  if (!existsSync(key)) {
    execFileSync("ssh-keygen", ["-t", "ed25519", "-N", "", "-C", "agent-playground", "-f", key], { stdio: "ignore" });
    console.log(ok(`Made an SSH key just for Agent Playground: ${tilde(key)}`));
  }
  const publicKey = readFileSync(`${key}.pub`, "utf8").trim().split(/\s+/).slice(0, 2).join(" ");
  const registered = execFileSync("runta", ["ssh", "key", "ls"], { env, encoding: "utf8" });
  if (!registered.includes(publicKey.split(" ")[1])) {
    execFileSync("runta", ["ssh", "key", "add", "agent-playground", `${key}.pub`], { env, stdio: "ignore" });
    console.log(ok("Registered it with your Runta account (runta ssh key ls shows it)"));
  }
  console.log(ok(`Opening Claude Code on ${name}, in ${playgroundRepoPath(repo)}. First time there: type /login to sign in.`));
  console.log("  To leave it running: Ctrl-b then d. To come back: apl connect.");
  // -A: attach to the playground's tmux session if it is there, or start it with Claude Code in it.
  const tmux = `tmux new-session -A -s ${TMUX_SESSION} -c ${playgroundRepoPath(repo)} ${CLAUDE_LAUNCH}`;
  const r = spawnSync("runta", ["ssh", rt.id, "--identity", key, "--", "-t", `bash -lc '${tmux}'`], { env, stdio: "inherit" });
  process.exitCode = r.status ?? 1;
}

/** One round in this process; start_round launches it in the background and round_status reads its progress. */
async function runner() {
  const { values } = parseArgs({ args: process.argv.slice(3), options: { repo: { type: "string" }, playground: { type: "string" }, round: { type: "string" }, "max-pairs": { type: "string" } } });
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
    link: harnessLink(rt, readAgentConfig(values.repo)),
    ...(values["max-pairs"] && { max_pairs: Number(values["max-pairs"]) }),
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
  else if (command === "install-skill") await installSkill();
  else if (command === "runner") await runner();
  else if (command === "connect") await connect(sub);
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
