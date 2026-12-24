// What `open-mic login` and `open-mic keys` tell a first-time user, step by step (SPEC §7): what the key is for, where to make
// it, how it is kept, and a way to open the page. The key is pasted hidden and checked with its provider before
// anything is saved. Every "how it's kept" line is something the code here or Runta's SDK guarantees.
import { spawn } from "node:child_process";
import { readHidden } from "./hidden-input.ts";
import { hostOf, type LlmEndpoint } from "@open-mic/core";
import { endpointLabel } from "./endpoint-check.ts";
import { bad, bold, cyan, dim, link, section, spin, steps, title, wrapPlain } from "./style.ts";

/** Runta's sign-up and sign-in page (runta.com and its docs link here; new accounts get $50 in credits, no card). */
export const RUNTA_DASHBOARD = "https://dashboard.runta.com/login";
/** What Runta is for, and how the Runta key is kept: said by open-mic login and by the panel's sign-in step. */
export const RUNTA_ABOUT = "Open Mic runs your agent on Runta: one locked-down cloud computer for your agent, and one where Claude Code runs the test rounds.";
export const runtaKept = (credentialsFile: string) => [
  `Saved only on this computer, in ${credentialsFile}, readable by your user account alone.`,
  "Sent only to Runta, never to Claude or into a chat.",
];

export function runtaScreen(credentialsFile: string): string {
  return [
    title("Sign in to Runta"),
    ...wrapPlain(RUNTA_ABOUT, 90).map((l) => `  ${l}`),
    "",
    steps([
      ["Sign up or sign in", link(RUNTA_DASHBOARD), "New accounts get $50 in free credits. No card needed."],
      ["Create an API key", `${bold("Settings → Runta API Keys")} in the dashboard`],
      ["Paste it below", "It starts with rt, and stays hidden as you paste."],
    ]),
    "",
    section("How it's kept", runtaKept(credentialsFile)),
    "",
  ].join("\n");
}

/** Who uses an endpoint's key: the agent, the playground's own models (simulated users, judge, fake services), or both. */
export interface KeyUse {
  agent: boolean;
  playground: boolean;
}

/** Who calls the endpoint with the key, in a sentence or two. */
export function keyWho(e: LlmEndpoint, use: KeyUse): string {
  if (!use.agent) return "Your agent doesn't call OpenAI, but the simulated users, the judge and the fake services do.";
  return `Your agent calls ${hostOf(e)} with it (it reads the key from ${e.key_env}).${use.playground ? " The simulated users, the judge and the fake services use it too." : " Only your agent uses it: the testing itself runs on the coding agent you already connected."}`;
}

/** "an OpenAI key", and for an address we have no name for, "a key for llm.acme.com". */
const aKey = (name: string) => (name.includes(".") ? `a key for ${name}` : `${/^([aeiou]|x)/i.test(name) ? "an" : "a"} ${name} key`);

/** What the agent runs on, in the user's words: "gpt-5", "deepseek-v3 through Fireworks" (another provider's model), "OpenAI" when there are many. */
function runsOn(e: LlmEndpoint): string {
  const label = endpointLabel(e);
  const models = e.models.map((m) => m.split("/").at(-1)!); // accounts/fireworks/models/deepseek-v3 -> deepseek-v3
  if (!models.length || models.length > 2) return label;
  const theirs = e.kind !== "openai-compatible" || models.every((m) => m.toLowerCase().includes(label.toLowerCase()));
  return `${models.join(" and ")}${theirs ? "" : ` through ${label}`}`;
}

/** Why a key is asked for, as the form's title: what the agent runs on, and so whose key it needs. `more`: it calls other endpoints too. */
export function whyKey(e: LlmEndpoint, use: KeyUse, more: boolean): string {
  const key = aKey(endpointLabel(e));
  if (!use.agent) return `The simulated users and the judge run on ${runsOn(e)}, so they need ${key}`;
  return `Your agent ${more ? "uses" : "runs on"} ${runsOn(e)}, so it needs ${key}`;
}
export const whySandboxKey = (label: string) => `Your agent runs its code on ${label}, so it needs ${aKey(label)}`;

/** How a key is kept, in the forms: one short line each. The terminal's own screens say it at length (keyKept, runtaKept). */
export const KEPT_ON_RUNTA = ["Saved in your Runta account, not on this computer.", "Your agent never sees it."];
export const KEPT_HERE = ["Saved only on this computer.", "Sent only to Runta.", "Never put in the chat."];
export const keyPays = (use: KeyUse) =>
  !use.agent ? "Pays for the simulated users and the judge." : use.playground ? "Pays for your agent and the simulated users." : "Pays only for your agent's own replies.";

/** How an LLM key is kept: said by open-mic keys and by the panel's key step. Each line is something the code or Runta guarantees. */
export function keyKept(e: LlmEndpoint, page: string | undefined): string[] {
  const label = endpointLabel(e);
  return [
    `Not on this computer: it goes from here to ${label} (to check it) and to Runta over HTTPS, and is never written to disk.`,
    "In your Runta account as a secret, which Runta never shows again (only a short redacted preview).",
    `Never inside your agent's computer: the agent sees a placeholder, and Runta's gateway adds the real key to requests to ${hostOf(e)}.`,
    `To revoke it, delete it ${page ? `at ${page}` : `in your ${label} account`}.`,
  ];
}

export function keyScreen(e: LlmEndpoint, use: KeyUse, page: string | undefined): string {
  const label = endpointLabel(e);
  const models = e.models.length ? `${label} checks the key and that ${e.models.join(", ")} ${e.models.length === 1 ? "exists" : "exist"} there,` : `${label} checks the key,`;
  return [
    title(`Store your ${label} API key`),
    ...wrapPlain(keyWho(e, use), 90).map((l) => `  ${l}`),
    "",
    steps([
      ["Create a key", page ? link(page) : `in your ${label} account`],
      ["Paste it below", "It stays hidden as you paste."],
      ["Checked, then saved", models, "then it goes to your Runta account."],
    ]),
    "",
    section("How it's kept", keyKept(e, page)),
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
