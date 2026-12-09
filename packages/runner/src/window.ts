// `apl` in an agent's repo: the Agent Playground window (SPEC §5.10). One tmux window: the user's own Claude Code on the
// left; on the right the Run view (the live panel) over a Commands area (a shell for apl); a two-row header
// (window-look.ts). Its own tmux server (-L apl, no user config), so the user's tmux is untouched. Run it again to come
// back: if the work has moved to the playground computer, Claude Code reopens there.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { listPlaygrounds } from "@agent-playground/core";
import { account, CLAUDE_STARTED, computerName, loadRuntaToken, repoHash, sh, type RuntimeLike } from "@agent-playground/runta";
import { claudeInstalled } from "./claude-setup.ts";
import { bold, dim } from "./style.ts";
import { commandsShell, toggleTabArgs, WINDOW_STYLE } from "./window-look.ts";

const SERVER = ["-L", "apl", "-f", "/dev/null"];
/** tmux on Agent Playground's own server. */
export const aplTmux = (...args: string[]) => execFileSync("tmux", [...SERVER, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const tmux = aplTmux;
/** A note apl logoff or apl shutdown leaves for the terminal that opened the window, which prints it once the window is gone. */
export const farewellFile = (session: string) => join(tmpdir(), `${session}.farewell`);
function takeFarewell(session: string): string | undefined {
  const file = farewellFile(session);
  if (!existsSync(file)) return undefined;
  const text = readFileSync(file, "utf8");
  rmSync(file, { force: true });
  return text;
}
/** The repo's window: one tmux session per repo, found again by name. */
export const windowSession = (repo: string) =>
  `apl-${basename(repo)
    .replace(/[^A-Za-z0-9_-]/g, "-")
    .slice(0, 30)}-${repoHash(repo)}`;
/** The panel's share of the window: half, so the map, the plan form and the rounds table have room beside Claude Code. */
export const PANEL_WIDTH = "50%";
/** Claude Code's first message in a new window: Agent Playground answers it with the welcome (the welcome tool). */
export const OPENING = "Start Agent Playground";

function hasTmux(): boolean {
  try {
    execFileSync("tmux", ["-V"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

/** Offers to install tmux with Homebrew; otherwise says how. */
async function getTmux(): Promise<boolean> {
  let brew = false;
  try {
    execFileSync("brew", ["--version"], { stdio: "ignore" });
    brew = true;
  } catch {
    // no Homebrew
  }
  if (!brew) {
    console.log(`\n  The Agent Playground window runs in tmux. Install it (${bold("sudo apt install tmux")} on Debian or Ubuntu), then run ${bold("apl")} again.\n`);
    return false;
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question(`\n  The Agent Playground window runs in tmux. Install it now with ${bold("brew install tmux")}? [Y/n] `)).trim().toLowerCase();
  rl.close();
  if (answer && answer !== "y" && answer !== "yes") return false;
  return spawnSync("brew", ["install", "tmux"], { stdio: "inherit" }).status === 0;
}

/**
 * The playground whose Claude Code already runs on its playground computer, if any: reopening the window then puts the
 * user back there instead of starting a new conversation on the laptop.
 */
async function runningOnRunta(repo: string): Promise<string | undefined> {
  try {
    loadRuntaToken();
  } catch {
    return undefined; // not signed in: nothing of theirs can be running
  }
  const names = listPlaygrounds(repo);
  if (!names.length) return undefined;
  const computers = await account().runta.runtimes.list(["running", "suspended", "paused"]);
  for (const name of names) {
    const rt = computers.find((r) => r.name === computerName("playground", { repo, name })) as unknown as RuntimeLike | undefined;
    if (rt && (await sh(rt, `test -e ${CLAUDE_STARTED}`, 30)).code === 0) return name;
  }
  return undefined;
}

/** The panel, restarted if it ever exits, so the window never loses it. */
export const panelCommand = (repo: string) => `while true; do ${JSON.stringify(process.execPath)} ${JSON.stringify(process.argv[1])} panel --repo ${JSON.stringify(repo)}; sleep 1; done`;

export async function openWindow(repo: string) {
  if (!hasTmux() && !(await getTmux())) return;
  if (!claudeInstalled()) {
    console.log(`\n  Agent Playground runs inside Claude Code, and it isn't installed here. Install it from ${bold("https://claude.com/claude-code")}, then run ${bold("apl")} again.\n`);
    return;
  }
  const session = windowSession(repo);
  let exists = true;
  try {
    tmux("has-session", "-t", session);
  } catch {
    exists = false;
  }
  if (!exists) {
    const cols = String(process.stdout.columns ?? 160);
    const rows = String(process.stdout.rows ?? 45);
    console.log(dim("  Checking whether this repo's playground is already running on Runta…"));
    const onRunta = await runningOnRunta(repo).catch(() => undefined);
    if (onRunta) console.log(dim(`  It is: opening ${onRunta} where you left it.`));
    const left = onRunta ? `${JSON.stringify(process.execPath)} ${JSON.stringify(process.argv[1])} connect ${onRunta} --in-window` : `claude "${OPENING}"`;
    // APL_WINDOW tells Claude Code's Agent Playground tools that the panel runs apl commands (window-note.ts)
    tmux("new-session", "-d", "-s", session, "-x", cols, "-y", rows, "-c", repo, "-e", "APL_WINDOW=1", left);
    tmux("set", "-s", "escape-time", "10"); // Claude Code interrupts on Esc: no delay
    tmux("set", "-s", "default-terminal", "tmux-256color");
    tmux("set", "-s", "focus-events", "on"); // Claude Code asks for it
    tmux("set", "-as", "terminal-features", ",*:hyperlinks"); // keep Claude Code's file links clickable
    for (const [option, value] of WINDOW_STYLE) tmux("set", "-t", session, option, value);
    tmux("set", "-t", session, "@apl_where", onRunta ? "the playground computer" : "your laptop");
    tmux("set", "-t", session, "@apl_title", onRunta ? `${onRunta} · ${basename(repo)}` : basename(repo));
    tmux("split-window", "-h", "-l", PANEL_WIDTH, "-t", session, "-c", repo, panelCommand(repo));
    // Commands is the right side's second tab: it waits in a hidden window until a click on the title (or t in the Run
    // view, or apl view in Commands) swaps it in.
    tmux("new-window", "-d", "-t", `${session}:1`, "-n", "commands", "-c", repo, commandsShell());
    tmux("bind", "-n", "MouseDown1Border", "if", "-F", "#{==:#{pane_index},1}", toggleTabArgs(session).join(" "));
    tmux("select-pane", "-t", `${session}:.{left}`);
  }
  if (process.env.TMUX) spawnSync("tmux", [...SERVER, "switch-client", "-t", session], { stdio: "inherit" });
  else spawnSync("tmux", [...SERVER, "attach", "-t", session], { stdio: "inherit" });
  const farewell = takeFarewell(session); // apl logoff or apl shutdown closed the window: say what happened
  if (farewell) console.log(`\n${farewell}`);
}
