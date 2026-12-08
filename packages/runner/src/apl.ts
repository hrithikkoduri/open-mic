// apl: the user's terminal entry point (SPEC §5.4, §7). Secrets are typed here, hidden, never in chat.
import { account, credentialsPath, keySecretName, keyStatus, saveRuntaToken } from "@agent-playground/runta";
import { Runta } from "@runta/runta-sdk";
import { readHidden } from "./hidden-input.ts";
import { bad, bold, ok, optional, table, tilde } from "./style.ts";

const PROVIDERS = ["openai", "anthropic"];
const commands: Record<string, string> = {
  login: "save your Runta token on this computer (hidden input)",
  status: "check you're signed in and which LLM keys are stored (never shows values)",
  "install-skill": "add the Agent Playground skill to your Claude Code (~/.claude/skills/agent-playground)",
  "key set <provider>": `store an LLM key as a Runta secret (hidden input); provider: ${PROVIDERS.join(" | ")}`,
  runner: "run rounds on the primary computer (M6)",
  "progress-page": "serve the progress page behind a secret-token link (M8)",
};
const usage = ["usage: apl <command>", "", ...Object.entries(commands).map(([c, d]) => `  ${c.padEnd(20)} ${d}`)].join("\n");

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

const [command, sub, arg] = process.argv.slice(2);
try {
  if (command === "login") await login();
  else if (command === "status") await status();
  else if (command === "install-skill") await installSkill();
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
