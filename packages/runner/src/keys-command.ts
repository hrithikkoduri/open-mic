// `open-mic keys` (SPEC §7): run in the agent's repo after Claude Code writes open-mic.yaml. Asks, hidden, for each LLM
// endpoint key that isn't stored yet (the agent's endpoints, plus OpenAI for the playground's own models when the agent
// has none they can use), checks it with the endpoint (and that the agent's models exist there), and stores it as a
// Runta secret. `open-mic keys <name>` replaces one.
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { keySecretName, SANDBOX_KEY } from "@open-mic/core";
import { account, readAgentConfig, type Account } from "@open-mic/runta";
import { checkEndpoint, endpointLabel, keyPageOf } from "./endpoint-check.ts";
import { keyTargets } from "./key-flows.ts";
import { askForKey, keyScreen } from "./onboarding.ts";
import { bold, next, ok, spin, table, tilde, warn } from "./style.ts";

export async function keysCommand(args: string[]) {
  const { values, positionals } = parseArgs({ args, options: { repo: { type: "string" }, playground: { type: "string" } }, allowPositionals: true });
  const repo = resolve(values.repo ?? process.cwd());
  if (!existsSync(join(repo, "open-mic.yaml")))
    throw new Error(`there's no open-mic.yaml in ${tilde(repo)}. Run open-mic keys in your agent's repo, once Claude Code has written that file (it tells you when).`);
  try {
    account();
  } catch {
    throw new Error(`sign in to Runta first: run ${bold("open-mic login")}. Your keys are stored in your Runta account.`);
  }
  const { acct, endpoints, stored, use } = await spin("Checking your stored keys…", () => keyTargets(repo, values.playground));
  const replace = positionals[0];
  if (replace && replace !== SANDBOX_KEY && !endpoints.some((e) => e.name === replace)) throw new Error(`no LLM endpoint "${replace}" here; this playground needs: ${endpoints.map((e) => e.name).join(", ")}`);
  const todo = endpoints.filter((e) => (replace ? e.name === replace : !stored[e.name]));

  if (!todo.length && !(await sandboxKeyMissing(repo, acct, replace))) {
    console.log(`\n  ${bold("Open Mic · LLM keys")}\n`);
    console.log(table(endpoints.map((e) => [e.name, ok("stored"), `${endpointLabel(e)} · Runta secret ${keySecretName(e.name)}`])));
    console.log(next(`All keys are stored. Go back to Claude Code. To replace one: ${bold(`open-mic keys ${endpoints[0].name}`)}`));
    return;
  }

  const notes: string[] = [];
  for (const e of todo) {
    const label = endpointLabel(e);
    const page = keyPageOf(e);
    console.log(keyScreen(e, use(e), page));
    let problems: string[] = [];
    const key = await askForKey(`${label} API key`, page, `Checking with ${label}…`, async (value) => {
      const check = await checkEndpoint(e, value);
      problems = check.problems;
      return check.refused;
    });
    console.log(`  ${ok(`${label} accepted the key`)}`);
    const secret = await spin("Saving to your Runta account…", () => acct.runta.secrets.set(keySecretName(e.name), key));
    console.log(`  ${ok(`Saved in your Runta account as the secret "${secret.displayName}"`)}`);
    for (const p of problems) console.log(`  ${warn(p)}`);
    notes.push(...problems);
  }
  await sandboxKey(repo, acct, replace);
  console.log(
    notes.length
      ? next(`Tell Claude Code what's above: it fixes open-mic.yaml, and the first test conversation checks it. The keys are saved.`)
      : next("Go back to Claude Code and say the keys are stored."),
  );
}

/** An outside sandbox provider (sandbox: external) needs its key stored too: is it missing, or being replaced? */
async function sandboxKeyMissing(repo: string, acct: Account, replace?: string): Promise<boolean> {
  const sandbox = readAgentConfig(repo).sandbox;
  if (sandbox.mode !== "external") return false;
  if (replace) return replace === SANDBOX_KEY;
  return !(await acct.runta.secrets.list()).some((s) => s.displayName === keySecretName(SANDBOX_KEY));
}

/**
 * Asks for the sandbox provider's key, hidden, checks the provider doesn't refuse it (a 401 or 403 with the key in the
 * header it expects), and stores it as the Runta secret open-mic-sandbox. Runta's gateway swaps it in (network.ts).
 */
async function sandboxKey(repo: string, acct: Account, replace?: string) {
  if (!(await sandboxKeyMissing(repo, acct, replace))) return;
  const sandbox = readAgentConfig(repo).sandbox;
  if (sandbox.mode !== "external") return;
  console.log(`\n  ${bold(`Your sandbox provider's key (${sandbox.host})`)}\n  The agent runs its code there. The key is kept in your Runta account and never enters the agent's computer.\n`);
  const key = await askForKey(`${sandbox.host} key`, undefined, `Checking with ${sandbox.host}…`, async (value) => {
    const status = await fetch(`https://${sandbox.host}/`, { headers: { [sandbox.header]: sandbox.value_template.replace("${secret}", value) } })
      .then((r) => r.status)
      .catch(() => 0);
    if (status === 401 || status === 403) return `${sandbox.host} refused the key (${status}). Paste the key again.`;
    return undefined; // reachable and not refused; the first test conversation checks it for real
  });
  const secret = await spin("Saving to your Runta account…", () => acct.runta.secrets.set(keySecretName(SANDBOX_KEY), key));
  console.log(`  ${ok(`Saved in your Runta account as the secret "${secret.displayName}"`)}`);
}
