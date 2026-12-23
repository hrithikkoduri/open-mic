// open-mic list and open-mic connect (SPEC §2 step 4): find a playground in the user's Runta account and open Claude Code on
// its playground computer, inside tmux, so closing the laptop leaves it running and `open-mic connect` comes back to it.
import { execFileSync, spawnSync } from "node:child_process";
import { account, agentNote, CLAUDE_LAUNCH, listPlaygroundEntries, repoHash, TMUX_SESSION, wakePlayground, type PlaygroundEntry } from "@open-mic/runta";
import { pickPlayground, rows, sortEntries } from "./playground-picker.ts";
import { attachKey, ensureKey, pinHostKey, sshArgs } from "./ssh-access.ts";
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
  const { rest } = account();
  const access = await ensureKey(rest);
  if (access.made) console.log(ok(`Made an SSH key just for Open Mic: ${tilde(access.key)}`));
  if (access.registered) console.log(ok("Registered it with your Runta account"));
  if (await attachKey(rest, entry.runtime_id, access.record.id)) {
    console.log(ok("Let that key into the playground computer"));
    await new Promise((r) => setTimeout(r, 5000)); // Runta applies it within a few seconds
  }
  const knownHosts = await pinHostKey(rest);
  console.log(ok(`Opening Claude Code for ${bold(entry.playground)} (${entry.repo_slug}). First time there: type /login to sign in.`));
  console.log(dim("  Leave it running: Ctrl-b then d. Come back: open-mic connect."));
  const r = spawnSync("ssh", sshArgs(entry.runtime_id, access.key, knownHosts, `bash -lc 'tmux new-session -A -s ${TMUX_SESSION} ${CLAUDE_LAUNCH} \\; set status ${inWindow ? "off" : "on"}'`), {
    stdio: "inherit",
  });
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
