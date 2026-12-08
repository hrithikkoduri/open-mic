// What `apl login` and `apl key set` tell a first-time user, step by step (SPEC §7): what the key is for, where to make
// it, how it is kept, and a way to open the page. The key is pasted hidden and checked with its provider before
// anything is saved. Every "how it's kept" line is something the code here or Runta's SDK guarantees.
import { spawn } from "node:child_process";
import { readHidden } from "./hidden-input.ts";
import { bad, bold, cyan, dim, link, section, spin, steps, title } from "./style.ts";

/** Runta's sign-up and sign-in page (runta.com and its docs link here; new accounts get $50 in credits, no card). */
export const RUNTA_DASHBOARD = "https://dashboard.runta.com/login";
export const KEY_PAGES: Record<string, string> = {
  openai: "https://platform.openai.com/api-keys",
  anthropic: "https://platform.claude.com/settings/keys",
};
const PROVIDER_NAME: Record<string, string> = { openai: "OpenAI", anthropic: "Anthropic" };
const PROVIDER_HOST: Record<string, string> = { openai: "api.openai.com", anthropic: "api.anthropic.com" };
export const providerName = (provider: string) => PROVIDER_NAME[provider] ?? provider;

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

export function keyScreen(provider: string): string {
  const name = providerName(provider);
  const why =
    provider === "openai"
      ? ["  The simulated users, the judge and the fake services use it, and so does your agent if", "  it calls OpenAI."]
      : ["  Only needed if your agent calls Anthropic: your agent uses it on its computer."];
  return [
    title(`Store your ${name} API key`),
    ...why,
    "",
    steps([
      ["Create a key", link(KEY_PAGES[provider])],
      ["Paste it below", "It stays hidden as you paste."],
      ["Checked, then saved", `${name} checks it, then it goes to your Runta account.`],
    ]),
    "",
    section("How it's kept", [
      `Not on this computer: it goes from this prompt to ${name} (to check it) and to Runta,\nover HTTPS, and is never written to disk here.`,
      "In your Runta account, as a secret. Runta never shows it again, not even to you:\nonly a short redacted preview.",
      `Never inside the computer your agent runs on. The agent sees a placeholder; Runta's\ngateway puts the real key into requests to ${PROVIDER_HOST[provider]} on their way out.`,
      `To revoke it, delete it at ${KEY_PAGES[provider]}.`,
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
export async function askForKey(label: string, page: string, checking: string, check: (value: string) => Promise<string | undefined>): Promise<string> {
  let opened = false;
  for (let tries = 0; tries < 3;) {
    const value = await readHidden(`  ${cyan("›")} ${bold(label)}${dim(opened ? "" : "  (Enter opens the page)")}: `);
    if (!value) {
      if (opened) throw new Error("no key entered: run the command again when you have it");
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
