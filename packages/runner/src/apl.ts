#!/usr/bin/env -S npx tsx
// apl: the user's terminal entry point (SPEC §5.4, §7). Secrets are typed here, hidden, never in chat.
import { account, credentialsPath, keySecretName, keyStatus, saveRuntaToken } from "@agent-playground/runta";
import { Runta } from "@runta/runta-sdk";
import { readHidden } from "./hidden-input.ts";

const PROVIDERS = ["openai", "anthropic"];
const commands: Record<string, string> = {
  login: "save your Runta token on this computer (hidden input)",
  status: "check you're signed in and which LLM keys are stored (never shows values)",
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
  console.log(`Signed in. Your account has ${runtimes.length} Runta computer(s).`);
}

async function keySet(provider: string | undefined) {
  if (!provider || !PROVIDERS.includes(provider)) throw new Error(`usage: apl key set <${PROVIDERS.join("|")}>`);
  const value = await readHidden(`${provider} API key (not shown): `);
  if (!value) throw new Error("no key entered");
  const secret = await account().runta.secrets.set(keySecretName(provider), value);
  console.log(`Saved as Runta secret "${secret.displayName}". It never goes inside the agent computer; Runta's gateway swaps it in.`);
}

async function status() {
  const acct = account(); // throws "run apl login" when there's no token
  const runtimes = await acct.runta.runtimes.list(); // fails on a bad or revoked token
  console.log(`Runta: signed in (${process.env.RUNTA_TOKEN ? "token from RUNTA_TOKEN" : `token in ${credentialsPath()}`}); ${runtimes.length} computer(s) in your account`);
  for (const [provider, id] of Object.entries(await keyStatus(acct, PROVIDERS))) {
    console.log(`${provider} key: ${id ? `stored (Runta secret "${keySecretName(provider)}")` : `missing; run \`apl key set ${provider}\``}`);
  }
}

const [command, sub, arg] = process.argv.slice(2);
try {
  if (command === "login") await login();
  else if (command === "status") await status();
  else if (command === "key" && sub === "set") await keySet(arg);
  else if (!command) console.log(usage);
  else {
    console.error(`apl ${command}: not built yet\n\n${usage}`);
    process.exitCode = 1;
  }
} catch (err) {
  console.error(`apl: ${(err as Error).message}`);
  process.exitCode = 1;
}
