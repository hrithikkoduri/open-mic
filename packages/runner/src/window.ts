// `open-mic` in an agent's repo: the Open Mic window (SPEC §5.10). One tmux window: the user's own Claude Code on the
// left; on the right the Run view (the live panel) over a Commands area (a shell for open-mic); a four-row header
// (window-look.ts). Its own tmux server (-L open-mic, no user config), so the user's tmux is untouched. Run it again to come
// back: if the work has moved to the playground computer, Claude Code reopens there.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { listPlaygrounds } from "@open-mic/core";
import { account, CLAUDE_STARTED, computerName, isShutDown, loadRuntaToken, repoHash, sh, wakePlayground, type RuntimeLike } from "@open-mic/runta";
import { claudeInstalled } from "./claude-setup.ts";
import { bad, bold, dim, ok } from "./style.ts";
import { commandsShell, panelColumns, toggleTabArgs, WINDOW_STYLE } from "./window-look.ts";

const SERVER = ["-L", "open-mic", "-f", "/dev/null"];
/** tmux on Open Mic's own server. */
export const openMicTmux = (...args: string[]) => execFileSync("tmux", [...SERVER, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const tmux = openMicTmux;
/** A note open-mic logoff or open-mic shutdown leaves for the terminal that opened the window, which prints it once the window is gone. */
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
  `open-mic-${basename(repo)
    .replace(/[^A-Za-z0-9_-]/g, "-")
    .slice(0, 30)}-${repoHash(repo)}`;
/** Claude Code's first message in a new window: Open Mic answers it with the welcome (the welcome tool). */
export const OPENING = "Start Open Mic";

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
    console.log(`\n  The Open Mic window runs in tmux. Install it (${bold("sudo apt install tmux")} on Debian or Ubuntu), then run ${bold("open-mic")} again.\n`);
    return false;
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question(`\n  The Open Mic window runs in tmux. Install it now with ${bold("brew install tmux")}? [Y/n] `)).trim().toLowerCase();
  rl.close();
  if (answer && answer !== "y" && answer !== "yes") return false;
  return spawnSync("brew", ["install", "tmux"], { stdio: "inherit" }).status === 0;
}

/**
 * The playground whose Claude Code already runs on its playground computer, if any: reopening the window then puts the
 * user back there instead of starting a new conversation on the laptop. A playground Runta shut down is started again
 * first (wakePlayground); if it can't be, the user is told why and the window opens on the laptop.
 */
async function runningOnRunta(repo: string): Promise<string | undefined> {
  try {
    loadRuntaToken();
  } catch {
    return undefined; // not signed in: nothing of theirs can be running
  }
  const names = listPlaygrounds(repo);
  if (!names.length) return undefined;
  const acct = account();
  const computers = await acct.runta.runtimes.list(["running", "suspended", "paused", "shutdown"]);
  for (const name of names) {
    const found = computers.find((r) => r.name === computerName("playground", { repo, name }));
    if (!found) continue;
    if (isShutDown(found)) {
      console.log(dim(`  Runta shut down ${name}'s computers: starting them again (about a minute)…`));
      try {
        await wakePlayground(acct, found);
        console.log(ok("Started again: same files, same watch link"));
      } catch (err) {
        console.log(`  ${bad((err as Error).message)}`);
        continue;
      }
    }
    const rt = found as unknown as RuntimeLike;
    if ((await sh(rt, `test -e ${CLAUDE_STARTED}`, 30)).code === 0) return name;
  }
  return undefined;
}

/** The panel, restarted if it ever exits, so the window never loses it. */
export const panelCommand = (repo: string) => `while true; do ${JSON.stringify(process.execPath)} ${JSON.stringify(process.argv[1])} panel --repo ${JSON.stringify(repo)}; sleep 1; done`;

export async function openWindow(repo: string) {
  if (!hasTmux() && !(await getTmux())) return;
  if (!claudeInstalled()) {
    console.log(`\n  Open Mic runs inside Claude Code, and it isn't installed here. Install it from ${bold("https://claude.com/claude-code")}, then run ${bold("open-mic")} again.\n`);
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
    // OPEN_MIC_WINDOW tells Claude Code's Open Mic tools that the panel runs open-mic commands (window-note.ts)
    tmux("new-session", "-d", "-s", session, "-x", cols, "-y", rows, "-c", repo, "-e", "OPEN_MIC_WINDOW=1", left);
    tmux("set", "-s", "escape-time", "10"); // Claude Code interrupts on Esc: no delay
    tmux("set", "-s", "default-terminal", "tmux-256color");
    tmux("set", "-s", "focus-events", "on"); // Claude Code asks for it
    tmux("set", "-as", "terminal-features", ",*:hyperlinks"); // keep Claude Code's file links clickable
    for (const [option, value] of WINDOW_STYLE) tmux("set", "-t", session, option, value);
    tmux("set", "-t", session, "@open_mic_where", onRunta ? "the playground computer" : "your laptop");
    tmux("set", "-t", session, "@open_mic_title", onRunta ? `${onRunta} · ${basename(repo)}` : basename(repo));
    tmux("split-window", "-h", "-l", String(panelColumns(Number(cols))), "-t", session, "-c", repo, panelCommand(repo));
    // Commands is the right side's second tab: it waits in a hidden window until a click on the title (or t in the Run
    // view, or open-mic view in Commands) swaps it in.
    tmux("new-window", "-d", "-t", `${session}:1`, "-n", "commands", "-c", repo, commandsShell());
    tmux("bind", "-n", "MouseDown1Border", "if", "-F", "#{==:#{pane_index},1}", toggleTabArgs(session).join(" "));
    tmux("select-pane", "-t", `${session}:.{left}`);
  }
  if (process.env.TMUX) spawnSync("tmux", [...SERVER, "switch-client", "-t", session], { stdio: "inherit" });
  else spawnSync("tmux", [...SERVER, "attach", "-t", session], { stdio: "inherit" });
  const farewell = takeFarewell(session); // open-mic logoff or open-mic shutdown closed the window: say what happened
  if (farewell) console.log(`\n${farewell}`);
}
