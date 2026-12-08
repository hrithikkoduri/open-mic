// `apl` in an agent's repo: the Agent Playground window (SPEC §5.10). One tmux window: the user's own Claude Code on the
// left, the live panel on the right, a header with the Agent Playground mark. Its own tmux server (-L apl, no user
// config), so the user's tmux is untouched and the window always looks the same. Run it again to come back to it.
import { execFileSync, spawnSync } from "node:child_process";
import { basename } from "node:path";
import { createInterface } from "node:readline/promises";
import { repoHash } from "@agent-playground/runta";
import { claudeInstalled } from "./claude-setup.ts";
import { bold } from "./style.ts";

const SERVER = ["-L", "apl", "-f", "/dev/null"];
const tmux = (...args: string[]) => execFileSync("tmux", [...SERVER, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
/** The panel's share of the window: room for the full audit and plan beside Claude Code. */
export const PANEL_WIDTH = "42%";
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

/** The window's look: a header bar, titled pane borders, the Agent Playground violet on the active pane. */
const STYLE: Array<[string, string]> = [
  ["status-position", "top"],
  ["status-style", "bg=colour236,fg=colour252"],
  ["status-left-length", "120"],
  ["status-right-length", "60"],
  ["status-left", " #[fg=colour141]◆ #[fg=colour255,bold]Agent Playground#[nobold]   #[fg=colour245]#{@apl_title} "],
  ["status-right", "#[fg=colour245]Claude Code on #[fg=colour252]#{@apl_where}  "],
  ["window-status-format", ""],
  ["window-status-current-format", ""],
  ["pane-border-status", "top"],
  ["pane-border-lines", "single"],
  ["pane-border-style", "fg=colour240"],
  ["pane-active-border-style", "fg=colour141"],
  ["pane-border-format", "#{?#{==:#{pane_index},0}, #[bold]Claude Code#[nobold] #[fg=colour245]· #{@apl_where} , #[fg=colour141]◆ #[fg=colour252,bold]Playground#[nobold] }"],
  ["mouse", "on"],
];

/** The panel, restarted if it ever exits, so the window never loses it. */
export const panelCommand = (repo: string) => `while true; do ${JSON.stringify(process.execPath)} ${JSON.stringify(process.argv[1])} panel --repo ${JSON.stringify(repo)}; sleep 1; done`;

export async function openWindow(repo: string) {
  if (!hasTmux() && !(await getTmux())) return;
  if (!claudeInstalled()) {
    console.log(`\n  Agent Playground runs inside Claude Code, and it isn't installed here. Install it from ${bold("https://claude.com/claude-code")}, then run ${bold("apl")} again.\n`);
    return;
  }
  const session = `apl-${basename(repo)
    .replace(/[^A-Za-z0-9_-]/g, "-")
    .slice(0, 30)}-${repoHash(repo)}`;
  let exists = true;
  try {
    tmux("has-session", "-t", session);
  } catch {
    exists = false;
  }
  if (!exists) {
    const cols = String(process.stdout.columns ?? 160);
    const rows = String(process.stdout.rows ?? 45);
    // APL_WINDOW tells Claude Code's Agent Playground tools that the panel runs apl commands (window-note.ts)
    tmux("new-session", "-d", "-s", session, "-x", cols, "-y", rows, "-c", repo, "-e", "APL_WINDOW=1", `claude "${OPENING}"`);
    tmux("set", "-s", "escape-time", "10"); // Claude Code interrupts on Esc: no delay
    tmux("set", "-s", "default-terminal", "tmux-256color");
    tmux("set", "-s", "focus-events", "on"); // Claude Code asks for it
    tmux("set", "-as", "terminal-features", ",*:hyperlinks"); // keep Claude Code's file links clickable
    for (const [option, value] of STYLE) tmux("set", "-t", session, option, value);
    tmux("set", "-t", session, "@apl_where", "your laptop");
    tmux("set", "-t", session, "@apl_title", basename(repo));
    tmux("split-window", "-h", "-l", PANEL_WIDTH, "-t", session, "-c", repo, panelCommand(repo));
    tmux("select-pane", "-t", `${session}:.{left}`);
  }
  if (process.env.TMUX) spawnSync("tmux", [...SERVER, "switch-client", "-t", session], { stdio: "inherit" });
  else spawnSync("tmux", [...SERVER, "attach", "-t", session], { stdio: "inherit" });
}
