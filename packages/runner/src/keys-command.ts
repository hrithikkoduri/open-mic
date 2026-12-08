// `apl keys` (SPEC §7): run in the agent's repo after Claude Code writes agent-playground.yaml. Asks, hidden, for each LLM
// endpoint key that isn't stored yet (the agent's endpoints, plus OpenAI for the playground's own models when the agent
// has none they can use), checks it with the endpoint (and that the agent's models exist there), and stores it as a
// Runta secret. `apl keys <name>` replaces one.
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { keySecretName } from "@agent-playground/core";
import { account } from "@agent-playground/runta";
import { checkEndpoint, endpointLabel, keyPageOf } from "./endpoint-check.ts";
import { keyTargets } from "./key-flows.ts";
import { askForKey, keyScreen } from "./onboarding.ts";
import { bold, next, ok, spin, table, tilde, warn } from "./style.ts";

export async function keysCommand(args: string[]) {
  const { values, positionals } = parseArgs({ args, options: { repo: { type: "string" }, playground: { type: "string" } }, allowPositionals: true });
  const repo = resolve(values.repo ?? process.cwd());
  if (!existsSync(join(repo, "agent-playground.yaml")))
    throw new Error(`there's no agent-playground.yaml in ${tilde(repo)}. Run apl keys in your agent's repo, once Claude Code has written that file (it tells you when).`);
  try {
    account();
  } catch {
    throw new Error(`sign in to Runta first: run ${bold("apl login")}. Your keys are stored in your Runta account.`);
  }
  const { acct, endpoints, stored, use } = await spin("Checking your stored keys…", () => keyTargets(repo, values.playground));
  const replace = positionals[0];
  if (replace && !endpoints.some((e) => e.name === replace)) throw new Error(`no LLM endpoint "${replace}" here; this playground needs: ${endpoints.map((e) => e.name).join(", ")}`);
  const todo = endpoints.filter((e) => (replace ? e.name === replace : !stored[e.name]));

  if (!todo.length) {
    console.log(`\n  ${bold("Agent Playground · LLM keys")}\n`);
    console.log(table(endpoints.map((e) => [e.name, ok("stored"), `${endpointLabel(e)} · Runta secret ${keySecretName(e.name)}`])));
    console.log(next(`All keys are stored. Go back to Claude Code. To replace one: ${bold(`apl keys ${endpoints[0].name}`)}`));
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
  console.log(
    notes.length
      ? next(`Tell Claude Code what's above: it fixes agent-playground.yaml, and the first test conversation checks it. The keys are saved.`)
      : next("Go back to Claude Code and say the keys are stored."),
  );
}
