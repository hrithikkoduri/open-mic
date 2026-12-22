// open-mic list and open-mic connect (SPEC §2 step 4): find a playground in the user's Runta account and open Claude Code on
// its playground computer, inside tmux, so closing the laptop leaves it running and `open-mic connect` comes back to it.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { account, agentNote, CLAUDE_LAUNCH, configDir, listPlaygroundEntries, loadRuntaToken, repoHash, TMUX_SESSION, wakePlayground, type PlaygroundEntry } from "@open-mic/runta";
import { pickPlayground, rows, sortEntries } from "./playground-picker.ts";
import { bold, dim, ok, tilde } from "./style.ts";

const NONE = "No playgrounds in your Runta account yet. In your agent's repo, ask Claude Code to test it with open mic.";
const interactive = () => Boolean(process.stdin.isTTY && process.stdout.isTTY);

/** The repo this command runs in, as computer names hash it; undefined outside a repo. */
function hereHash(): string | undefined {
  try {
    execFileSync("git", ["rev-parse", "--git-dir"], { stdio: "ignore" });
    return repoHash(process.cwd());
  } catch {
    return undefined;
  }
}

/**
 * The SSH key just for Open Mic (~/.config/open-mic/ssh_ed25519), made and registered with the
 * user's Runta account the first time; their own ~/.ssh keys are never used.
 */
function sshKey(env: NodeJS.ProcessEnv): string {
  const key = `${configDir()}/ssh_ed25519`;
  if (!existsSync(key)) {
    execFileSync("ssh-keygen", ["-t", "ed25519", "-N", "", "-C", "open-mic", "-f", key], { stdio: "ignore" });
    console.log(ok(`Made an SSH key just for Open Mic: ${tilde(key)}`));
  }
  const publicKey = readFileSync(`${key}.pub`, "utf8").trim().split(/\s+/)[1];
  if (!execFileSync("runta", ["ssh", "key", "ls"], { env, encoding: "utf8" }).includes(publicKey)) {
    execFileSync("runta", ["ssh", "key", "add", "--name", "open-mic", `${key}.pub`], { env, stdio: "ignore" }); // the name is a flag (CLI 0.2.22)
    console.log(ok("Registered it with your Runta account (runta ssh key ls shows it)"));
  }
  return key;
}

/**
 * Runta lets an SSH key into a computer only once it is attached to that computer; registering it with the account
 * isn't enough (a computer made before the key was registered refused it: ssh asked for a password, 2026-12-09).
 */
async function attachKey(runtimeId: string, publicKeyFile: string) {
  const { rest } = account();
  const publicKey = readFileSync(publicKeyFile, "utf8").trim().split(/\s+/)[1];
  const listed = await rest.api<{ data: unknown }>("GET", "/v2/ssh-keys");
  const keys = (Array.isArray(listed.data) ? listed.data : (Object.values(listed.data as object).find(Array.isArray) ?? [])) as Array<{ id: string; public_key: string }>;
  const mine = keys.find((k) => k.public_key.includes(publicKey));
  if (!mine) throw new Error("Open Mic's SSH key isn't in your Runta account: run open-mic connect again");
  const attached = await rest.api<{ data: unknown }>("GET", `/v2/runtimes/${runtimeId}/ssh-keys`);
  const on = (Array.isArray(attached.data) ? attached.data : (Object.values(attached.data as object).find(Array.isArray) ?? [])) as Array<{ id: string }>;
  if (on.some((k) => k.id === mine.id)) return;
  const { data: rt } = await rest.api<{ data: { revision: number } }>("GET", `/v2/runtimes/${runtimeId}`); // the API wants the current revision
  await rest.api("PUT", `/v2/runtimes/${runtimeId}/ssh-keys/${mine.id}?expected_revision=${rt.revision}`);
  console.log(ok("Let that key into the playground computer"));
  await new Promise((r) => setTimeout(r, 5000)); // Runta applies it within a few seconds
}

/** tmux -A: attach to the playground's session if it is there, or start it with Claude Code in it. */
async function open(entry: PlaygroundEntry, inWindow = false) {
  if (entry.computer_state === "shutdown") {
    console.log(dim(`  Runta shut down ${entry.playground}'s computers: starting them again (about a minute)…`));
    const acct = account();
    const woke = await wakePlayground(acct, await acct.runta.runtimes.get(entry.runtime_id));
    console.log(ok("Started again: same files, same watch link"));
    const note = agentNote(woke);
    if (note) console.log(dim(`  ${note}`));
  } else if (entry.computer_state === "suspended" || entry.computer_state === "paused") {
    console.log(dim(`  ${entry.playground}'s computer is asleep (nothing ran for a while): waking it…`));
    await (await account().runta.runtimes.get(entry.runtime_id)).resume();
  }
  const env = { ...process.env, RUNTA_TOKEN: loadRuntaToken() };
  const key = sshKey(env);
  await attachKey(entry.runtime_id, `${key}.pub`);
  console.log(ok(`Opening Claude Code for ${bold(entry.playground)} (${entry.repo_slug}). First time there: type /login to sign in.`));
  console.log(dim("  Leave it running: Ctrl-b then d. Come back: open-mic connect."));
  const r = spawnSync(
    "runta",
    ["ssh", entry.runtime_id, "--identity", key, "--", "-t", `bash -lc 'tmux new-session -A -s ${TMUX_SESSION} ${CLAUDE_LAUNCH} \\; set status ${inWindow ? "off" : "on"}'`],
    { env, stdio: "inherit" },
  );
  process.exitCode = r.status ?? 1;
}

/** inWindow: opened in the open-mic window's left pane, whose header already says where Claude Code is, so the playground computer's own tmux bar is hidden. */
export async function connect(name: string | undefined, inWindow = false) {
  // Inside the open-mic window Claude Code already shows on the left; a second view of the same session would fight it for size.
  if (!inWindow && /\/open-mic,/.test(process.env.TMUX ?? "")) {
    console.log(`\n  ${ok("Claude Code is already open on the left of this window.")} ${dim("open-mic connect is for coming back from another terminal.")}\n`);
    return;
  }
  const entries = await listPlaygroundEntries(account());
  if (!entries.length) throw new Error(NONE);
  const here = hereHash();
  let matches = name ? entries.filter((e) => e.playground === name) : entries;
  if (name && !matches.length) throw new Error(`no playground named ${name}. open-mic list shows them all`);
  if (name && matches.length > 1 && matches.some((e) => e.repo_hash === here)) matches = matches.filter((e) => e.repo_hash === here);
  if (matches.length === 1) return await open(matches[0], inWindow);
  if (!interactive()) throw new Error(`${matches.length} playgrounds match: run open-mic connect <name> (open-mic list shows them)`);
  await open(await pickPlayground(matches, here, "Connect to which playground?"), inWindow);
}

/** pick: Enter connects to the chosen playground (off in the open-mic window, where Claude Code is already on the left). */
export async function list(pick = true) {
  const entries = await listPlaygroundEntries(account());
  if (!entries.length) return console.log(`\n  ${NONE}\n`);
  const here = hereHash();
  if (!pick || !interactive()) return console.log(["", ...rows(sortEntries(entries, here)).map((r) => `  ${r}`), ""].join("\n"));
  await open(await pickPlayground(entries, here, `${entries.length} playground${entries.length === 1 ? "" : "s"} · type to search, Enter to connect`));
}
