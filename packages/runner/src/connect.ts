// apl list and apl connect (SPEC §2 step 4): find a playground in the user's Runta account and open Claude Code on
// its playground computer, inside tmux, so closing the laptop leaves it running and `apl connect` comes back to it.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { account, CLAUDE_LAUNCH, configDir, listPlaygroundEntries, loadRuntaToken, repoHash, TMUX_SESSION, type PlaygroundEntry } from "@agent-playground/runta";
import { pickPlayground, rows, sortEntries } from "./playground-picker.ts";
import { bold, dim, ok, tilde } from "./style.ts";

const NONE = "No playgrounds in your Runta account yet. In your agent's repo, ask Claude Code to test it in agent playground.";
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
 * The SSH key just for Agent Playground (~/.config/agent-playground/ssh_ed25519), made and registered with the
 * user's Runta account the first time; their own ~/.ssh keys are never used.
 */
function sshKey(env: NodeJS.ProcessEnv): string {
  const key = `${configDir()}/ssh_ed25519`;
  if (!existsSync(key)) {
    execFileSync("ssh-keygen", ["-t", "ed25519", "-N", "", "-C", "agent-playground", "-f", key], { stdio: "ignore" });
    console.log(ok(`Made an SSH key just for Agent Playground: ${tilde(key)}`));
  }
  const publicKey = readFileSync(`${key}.pub`, "utf8").trim().split(/\s+/)[1];
  if (!execFileSync("runta", ["ssh", "key", "ls"], { env, encoding: "utf8" }).includes(publicKey)) {
    execFileSync("runta", ["ssh", "key", "add", "agent-playground", `${key}.pub`], { env, stdio: "ignore" });
    console.log(ok("Registered it with your Runta account (runta ssh key ls shows it)"));
  }
  return key;
}

/** tmux -A: attach to the playground's session if it is there, or start it with Claude Code in it. */
function open(entry: PlaygroundEntry, inWindow = false) {
  const env = { ...process.env, RUNTA_TOKEN: loadRuntaToken() };
  const key = sshKey(env);
  console.log(ok(`Opening Claude Code for ${bold(entry.playground)} (${entry.repo_slug}). First time there: type /login to sign in.`));
  console.log(dim("  Leave it running: Ctrl-b then d. Come back: apl connect."));
  const r = spawnSync(
    "runta",
    ["ssh", entry.runtime_id, "--identity", key, "--", "-t", `bash -lc 'tmux new-session -A -s ${TMUX_SESSION} ${CLAUDE_LAUNCH} \\; set status ${inWindow ? "off" : "on"}'`],
    { env, stdio: "inherit" },
  );
  process.exitCode = r.status ?? 1;
}

/** inWindow: opened in the apl window's left pane, whose header already says where Claude Code is, so the playground computer's own tmux bar is hidden. */
export async function connect(name: string | undefined, inWindow = false) {
  const entries = await listPlaygroundEntries(account());
  if (!entries.length) throw new Error(NONE);
  const here = hereHash();
  let matches = name ? entries.filter((e) => e.playground === name) : entries;
  if (name && !matches.length) throw new Error(`no playground named ${name}. apl list shows them all`);
  if (name && matches.length > 1 && matches.some((e) => e.repo_hash === here)) matches = matches.filter((e) => e.repo_hash === here);
  if (matches.length === 1) return open(matches[0], inWindow);
  if (!interactive()) throw new Error(`${matches.length} playgrounds match: run apl connect <name> (apl list shows them)`);
  open(await pickPlayground(matches, here, "Connect to which playground?"), inWindow);
}

export async function list() {
  const entries = await listPlaygroundEntries(account());
  if (!entries.length) return console.log(`\n  ${NONE}\n`);
  const here = hereHash();
  if (!interactive()) return console.log(["", ...rows(sortEntries(entries, here)).map((r) => `  ${r}`), ""].join("\n"));
  open(await pickPlayground(entries, here, `${entries.length} playground${entries.length === 1 ? "" : "s"} · type to search, Enter to connect`));
}
