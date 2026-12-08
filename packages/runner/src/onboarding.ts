// What `apl login` and `apl keys` tell a first-time user, step by step (SPEC §7): what the key is for, where to make
// it, how it is kept, and a way to open the page. The key is pasted hidden and checked with its provider before
// anything is saved. Every "how it's kept" line is something the code here or Runta's SDK guarantees.
import { spawn } from "node:child_process";
import { readHidden } from "./hidden-input.ts";
import { hostOf, type LlmEndpoint } from "@agent-playground/core";
import { endpointLabel } from "./endpoint-check.ts";
import { bad, bold, cyan, dim, link, section, spin, steps, title } from "./style.ts";

/** Runta's sign-up and sign-in page (runta.com and its docs link here; new accounts get $50 in credits, no card). */
export const RUNTA_DASHBOARD = "https://dashboard.runta.com/login";
export function runtaScreen(credentialsFile: string): string {
  return [
    title("Sign in to Runta"),
    "  Agent Playground runs your agent on Runta: one locked-down cloud computer for your agent,",
    "  and one where Claude Code runs the test rounds.",
    "",
    steps([
      ["Sign up or sign in", link(RUNTA_DASHBOARD), "New accounts get $50 in free credits. No card needed."],
      ["Create an API key", `${bold("Settings → Runta API Keys")} in the dashboard`],
      ["Paste it below", "It starts with rt, and stays hidden as you paste."],
    ]),
    "",
    section("How it's kept", [`Saved only on this computer, in ${credentialsFile},\nreadable by your user account alone.`, "Sent only to Runta, never to Claude or into a chat."]),
    "",
  ].join("\n");
}

/** Who uses an endpoint's key: the agent, the playground's own models (simulated users, judge, fake services), or both. */
export interface KeyUse {
  agent: boolean;
  playground: boolean;
}

export function keyScreen(e: LlmEndpoint, use: KeyUse, page: string | undefined): string {
  const label = endpointLabel(e);
  const host = hostOf(e);
  const who = use.agent
    ? [`  Your agent calls ${host} with it (it reads the key from ${e.key_env}).`, ...(use.playground ? ["  The simulated users, the judge and the fake services use it too."] : [])]
    : [`  Your agent doesn't call OpenAI, but the simulated users, the judge and the fake services do.`];
  const models = e.models.length ? `${label} checks the key and that ${e.models.join(", ")} ${e.models.length === 1 ? "exists" : "exist"} there,` : `${label} checks the key,`;
  return [
    title(`Store your ${label} API key`),
    ...who,
    "",
    steps([
      ["Create a key", page ? link(page) : `in your ${label} account`],
      ["Paste it below", "It stays hidden as you paste."],
      ["Checked, then saved", models, "then it goes to your Runta account."],
    ]),
    "",
    section("How it's kept", [
      `Not on this computer: it goes from this prompt to ${label} (to check it) and to Runta,\nover HTTPS, and is never written to disk here.`,
      "In your Runta account, as a secret. Runta never shows it again, not even to you:\nonly a short redacted preview.",
      `Never inside the computer your agent runs on. The agent sees a placeholder; Runta's\ngateway puts the real key into requests to ${host} on their way out.`,
      `To revoke it, delete it ${page ? `at ${page}` : `in your ${label} account`}.`,
    ]),
    "",
  ].join("\n");
}

export function openInBrowser(url: string): boolean {
  const command = process.platform === "darwin" ? "open" : process.platform === "win32" ? "explorer" : "xdg-open";
  try {
    spawn(command, [url], { stdio: "ignore", detached: true }).unref();
    return true;
  } catch {
    return false;
  }
}

/**
 * Asks for a key, hidden. Enter on its own opens the page where the key is made; a key the check refuses is asked for
 * again (three tries), saying why. Returns the accepted key, or throws.
 */
export async function askForKey(label: string, page: string | undefined, checking: string, check: (value: string) => Promise<string | undefined>): Promise<string> {
  let opened = false;
  for (let tries = 0; tries < 3;) {
    const value = await readHidden(`  ${cyan("›")} ${bold(label)}${dim(opened || !page ? "" : "  (Enter opens the page)")}: `);
    if (!value) {
      if (opened || !page) throw new Error("no key entered: run the command again when you have it");
      opened = true;
      console.log(dim(openInBrowser(page) ? `  Opened ${page} in your browser. Create the key, then paste it here.` : `  Open ${page}, create the key, then paste it here.`));
      continue;
    }
    tries++;
    const problem = await spin(checking, () => check(value));
    if (!problem) return value;
    console.log(`  ${bad(problem)}${tries < 3 ? dim(" Try again.") : ""}`);
  }
  throw new Error("the key was refused three times; nothing was saved");
}
