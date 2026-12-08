// What `apl login` and `apl key set` tell a first-time user, step by step (SPEC §7): what the key is for, where to get it,
// and a way to open that page. The key is pasted hidden and checked with its provider before anything is saved.
import { spawn } from "node:child_process";
import { readHidden } from "./hidden-input.ts";
import { bold } from "./style.ts";

/** Runta's sign-up and sign-in page (runta.com and its docs link here; new accounts get $50 in credits, no card). */
export const RUNTA_DASHBOARD = "https://dashboard.runta.com/login";
export const KEY_PAGES: Record<string, string> = {
  openai: "https://platform.openai.com/api-keys",
  anthropic: "https://platform.claude.com/settings/keys",
};

export const RUNTA_INTRO = [
  "",
  `  ${bold("Sign in to Runta")}`,
  "",
  "  Agent Playground runs your agent on Runta: a locked-down cloud computer for your agent, and one for Claude Code",
  "  to run the test rounds. You need a Runta account and a Runta API key.",
  "",
  `  1. Sign up or sign in at ${bold(RUNTA_DASHBOARD)}`,
  "     New accounts get $50 in free credits; no card needed.",
  `  2. In the dashboard, go to ${bold("Settings → Runta API Keys")} and create a key.`,
  "  3. Copy it (it starts with rt) and paste it below. It stays hidden as you paste.",
  "",
];

export function keyIntro(provider: string): string[] {
  const name = provider === "openai" ? "OpenAI" : "Anthropic";
  const why =
    provider === "openai"
      ? ["  Agent Playground needs an OpenAI API key: the simulated users, the judge and the fake services use it, and so", "  does your agent if it calls OpenAI."]
      : ["  Only needed if your agent calls Anthropic: your agent uses it on the agent computer."];
  return [
    "",
    `  ${bold(`Store your ${name} API key`)}`,
    "",
    ...why,
    "  It's saved as a secret in your Runta account, not on this laptop, and never goes inside the computer your agent",
    "  runs on: Runta adds it to requests on their way out.",
    "",
    `  Create one at ${bold(KEY_PAGES[provider])} and paste it below. It stays hidden as you paste.`,
    "",
  ];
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
 * again (three tries). Returns the accepted key, or throws.
 */
export async function askForKey(label: string, page: string, check: (value: string) => Promise<string | undefined>): Promise<string> {
  let opened = false;
  for (let tries = 0; tries < 3;) {
    const value = await readHidden(`  ${label}${opened ? "" : " (press Enter to open the page)"}: `);
    if (!value) {
      if (opened) throw new Error("no key entered: run the command again when you have it");
      opened = true;
      console.log(openInBrowser(page) ? `  Opened ${page} in your browser. Create the key, then paste it here.` : `  Open ${page}, create the key, then paste it here.`);
      continue;
    }
    tries++;
    const problem = await check(value);
    if (!problem) return value;
    console.log(`  ✗ ${problem}${tries < 3 ? " Try again." : ""}`);
  }
  throw new Error("the key was refused three times; nothing was saved");
}
