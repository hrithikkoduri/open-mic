// `open-mic` in an agent's repo: the Open Mic window (SPEC §5.10). One tmux window: the user's own Claude Code on the
// left; on the right the Run view (the live panel) over a Commands area (a shell for open-mic); a four-row header
// (window-look.ts). Its own tmux server (-L open-mic, no user config), so the user's tmux is untouched. Run it again to come
// back: it asks which of the repo's sessions to open (session-picker.ts), and one on the playground computer reopens there.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { ASK_AUDIT, type Finding, listFinishedPlaygrounds, listPlaygrounds, PICK_UP_AUDIT, playgroundDriver, READ_AUDIT } from "@open-mic/core";
import {
  account,
  agentNote,
  CLAUDE_STARTED,
  DRIVERS,
  driverName,
  type Driver,
  listPlaygroundEntries,
  loadRuntaToken,
  repoHash,
  repoSlug,
  sh,
  shellQuote,
  wakePlayground,
  type Account,
  type PlaygroundEntry,
  type RuntimeLike,
} from "@open-mic/runta";
import { claudeInstalled } from "./claude-setup.ts";
import { codexInstalled } from "./codex-setup.ts";
import { laptopNote, pickSession, sessionChoices, type SessionChoice } from "./session-picker.ts";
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

/** Claude Code's first message when the user picks a playground whose work is on this laptop. */
export const carryOnMessage = (name: string) => `Open Mic: carry on with the ${name} playground`;

/** Claude Code's first message when the user opens a finished playground: what it found, from its report. */
export const finishedMessage = (name: string, report = true) =>
  report
    ? `Open Mic: the ${name} playground is finished. Read .open-mic/${name}/report.md and tell me what it found`
    : `Open Mic: the ${name} playground is finished, without a report. Read its rounds in .open-mic/${name}/state/ and tell me what it found`;

/** What the window's left pane runs, and what its header says. */
export interface Opening {
  left: string;
  /** The agent on the left, when the window knows it (on the playground computer, whoever setup installed there). */
  driver?: Driver;
  where: "the playground computer" | "your laptop";
  title?: string;
}

/**
 * What Claude Code may do without asking while it reads the agent: Open Mic's own reading tools, and writing in
 * Open Mic's own folder. Everything else asks, as the user has it set up. Codex has no such list.
 */
const AUDIT_TOOLS = ["Edit(.open-mic/**)", ...["scan_repo", "save_audit", "add_finding", "show_status", "show_move"].map((t) => `mcp__plugin_open-mic_open-mic__${t}`)];

/** The coding agent on the laptop with its first message: Claude Code or Codex, with the user's own permissions. */
const agentHere = (driver: Driver, message: string, title?: string, allowed: string[] = []): Opening => ({
  left: [driver, shellQuote(message), ...(allowed.length && driver === "claude" ? ["--allowedTools", shellQuote(allowed.join(","))] : [])].join(" "),
  where: "your laptop",
  title,
  driver,
});

/** The coding agent reading this repo's agent, for its audit; or answering a question about it. */
export const auditOpening = (driver: Driver, question?: string): Opening => agentHere(driver, question ? `${ASK_AUDIT} ${question}` : READ_AUDIT, undefined, AUDIT_TOOLS);
/** The coding agent carrying on from the audit open-mic.dev made: it starts out knowing it. */
export const pickUpOpening = (driver: Driver): Opening => agentHere(driver, PICK_UP_AUDIT, undefined, AUDIT_TOOLS);
/** A new session, on what the user picked from the audit: its findings, together, and whether to cut its cost too. */
export const picksOpening = (driver: Driver, findings: Finding[], cheaper: boolean): Opening =>
  agentHere(
    driver,
    findings.length
      ? `Open Mic: test ${findings.length === 1 ? "finding" : "findings"} ${findings.map((f) => f.id).join(", ")} of the audit. Cost round: ${cheaper ? "yes" : "no"}.`
      : "Open Mic: make my agent cost less, from the audit.",
  );

/** Which agent a laptop playground reopens with: the one that started it (start_playground wrote it), else the default. */
const driverOf = (repo: string, name: string, fallback: Driver): Driver => playgroundDriver({ repo, name }) ?? fallback;
const onPlaygroundComputer = (name: string): Opening => ({
  left: `${JSON.stringify(process.execPath)} ${JSON.stringify(process.argv[1])} connect ${name} --in-window`,
  where: "the playground computer",
  title: name,
});

/** This repo's playgrounds on Runta; none when not signed in, and a note when Runta can't be reached. */
async function onRunta(repo: string, say: (line: string) => void = (l) => console.log(dim(`  ${l}`))): Promise<{ acct?: Account; entries: PlaygroundEntry[] }> {
  try {
    loadRuntaToken();
  } catch {
    return { entries: [] }; // not signed in: nothing of theirs can be on Runta
  }
  try {
    const acct = account();
    return { acct, entries: await listPlaygroundEntries(acct, { hash: repoHash(repo), slug: repoSlug(repo) }) };
  } catch (err) {
    say(`Couldn't reach Runta (${(err as Error).message}): showing this laptop's playgrounds only.`);
    return { entries: [] };
  }
}

/** The repo's sessions (sessionChoices), with the Runta account when signed in. */
export async function repoSessions(repo: string, say?: (line: string) => void): Promise<{ acct?: Account; choices: SessionChoice[] }> {
  const { acct, entries } = await onRunta(repo, say);
  return { acct, choices: sessionChoices(listPlaygrounds(repo), entries, (name) => laptopNote(repo, name), listFinishedPlaygrounds(repo)) };
}

/**
 * What opening one session means: the command for the agent's pane and where it runs. A shut-down playground is
 * started again first; if Runta refuses, this throws with Runta's reason (never a quiet fall back to the laptop).
 */
export async function openingFor(repo: string, choice: SessionChoice, driver: Driver, acct: Account | undefined, say: (line: string) => void = () => {}): Promise<Opening> {
  if (choice.kind === "new") return agentHere(driver, OPENING);
  if (choice.kind === "laptop") return agentHere(driverOf(repo, choice.playground, driver), carryOnMessage(choice.playground), choice.playground);
  if (choice.kind === "finished") return agentHere(driver, finishedMessage(choice.playground, choice.finished.report !== false), choice.playground);
  const there = { ...onPlaygroundComputer(choice.playground), driver: driverOf(repo, choice.playground, driver) };
  if (choice.kind === "runta") return there;
  if (!acct) throw new Error("sign in to Runta first: run open-mic login");
  say(`Starting ${choice.playground}'s computers again (about a minute)…`);
  const rt = await acct.runta.runtimes.get(choice.entry.runtime_id);
  const woke = await wakePlayground(acct, rt);
  say("Started again: same files, same watch link");
  const note = agentNote(woke);
  if (note) say(note);
  const moved = (await sh(rt as unknown as RuntimeLike, `test -e ${CLAUDE_STARTED}`, 30)).code === 0;
  return moved ? there : agentHere(driverOf(repo, choice.playground, driver), carryOnMessage(choice.playground), choice.playground);
}

/**
 * Where a playground just set up on Runta goes on: its own computer. The sessions list can't say so yet: it calls a
 * session "on Runta" once the agent has started there, which is what this opening does.
 */
export async function openingThere(repo: string, playground: string, driver: Driver, say?: (line: string) => void): Promise<{ acct?: Account; opening: Opening }> {
  const { acct, entries } = await onRunta(repo, say);
  return { acct, opening: thereOf(repo, playground, driver, entries) };
}

/** The opening on a playground's own computer; throws with the reason when it can't be opened there now. */
export function thereOf(repo: string, playground: string, driver: Driver, entries: PlaygroundEntry[]): Opening {
  const entry = entries.find((e) => e.playground === playground);
  if (!entry) throw new Error(`couldn't find ${playground}'s computer on Runta`);
  if (entry.computer_state === "shutdown") throw new Error(`${playground}'s computer was shut down${entry.stopped_why ? `: ${entry.stopped_why}` : ""}`);
  return { ...onPlaygroundComputer(playground), driver: driverOf(repo, playground, driver) };
}

/**
 * Which session the window opens: with no playground yet, a new one; otherwise the user picks from the repo's
 * playgrounds (sessionChoices) or starts something new. If Runta refuses to start a shut-down one, the user is told
 * why and picks again: the window never falls back to the laptop on its own. Undefined: they quit.
 */
async function chooseSession(repo: string, driver: Driver): Promise<Opening | undefined> {
  console.log(dim("  Looking for this repo's playgrounds…"));
  const { acct, choices } = await repoSessions(repo);
  if (choices.length === 1 && choices[0].kind === "new") return agentHere(driver, OPENING);
  for (;;) {
    let choice: SessionChoice;
    try {
      choice = await pickSession(choices);
    } catch {
      return undefined; // Ctrl-C or Esc
    }
    try {
      return await openingFor(repo, choice, driver, acct, (line) => console.log(line.startsWith("Started") ? ok(line) : dim(`  ${line}`)));
    } catch (err) {
      console.log(`  ${bad((err as Error).message)}`);
      console.log(dim("  Nothing opened. Pick another session, or try this one again in a few minutes."));
    }
  }
}

/**
 * The window is open with Claude Code on the laptop, but some of this repo's playgrounds are on Runta (an old window
 * would otherwise hide them): offer to close it and pick. True: closed.
 */
async function closeLaptopWindow(repo: string, session: string): Promise<boolean> {
  let where = "";
  try {
    where = tmux("show", "-t", session, "-v", "@open_mic_where");
  } catch {
    return false;
  }
  if (where !== "your laptop") return false;
  const away = sessionChoices([], (await onRunta(repo)).entries, () => "").flatMap((c) => (c.kind === "runta" || c.kind === "wake" ? [c.playground] : []));
  if (!away.length) return false;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (
    await rl.question(
      `\n  This window has Claude Code on your laptop, but ${away.map((n) => bold(n)).join(", ")} ${away.length === 1 ? "is" : "are"} on Runta.\n  Close this window and pick a session? Claude Code here stops. [y/N] `,
    )
  )
    .trim()
    .toLowerCase();
  rl.close();
  if (answer !== "y" && answer !== "yes") return false;
  tmux("kill-session", "-t", session);
  return true;
}

/** The panel, restarted if it ever exits, so the window never loses it. */
export const panelCommand = (repo: string) => `while true; do ${JSON.stringify(process.execPath)} ${JSON.stringify(process.argv[1])} panel --repo ${JSON.stringify(repo)}; sleep 1; done`;

/** The agent a new session opens with: the one asked for (open-mic --codex), else Claude Code if installed, else Codex. */
export function pickDriver(asked?: Driver): Driver | undefined {
  const installed = { claude: claudeInstalled(), codex: codexInstalled() };
  if (asked) return installed[asked] ? asked : undefined;
  return installed.claude ? "claude" : installed.codex ? "codex" : undefined;
}

export async function openWindow(repo: string, asked?: Driver) {
  if (!hasTmux() && !(await getTmux())) return;
  const driver = pickDriver(asked);
  if (!driver) {
    console.log(
      asked === "codex"
        ? `\n  Codex isn't installed here. Install it from ${bold("https://developers.openai.com/codex")}, run ${bold("open-mic setup")}, then ${bold("open-mic --codex")} again.\n`
        : `\n  Open Mic runs inside Claude Code or Codex, and neither is installed here. Install Claude Code from ${bold("https://claude.com/claude-code")}, then run ${bold("open-mic")} again.\n`,
    );
    return;
  }
  const session = windowSession(repo);
  let exists = true;
  try {
    tmux("has-session", "-t", session);
  } catch {
    exists = false;
  }
  if (exists && (await closeLaptopWindow(repo, session))) exists = false;
  if (!exists) {
    const opening = await chooseSession(repo, driver);
    if (!opening) return;
    const cols = String(process.stdout.columns ?? 160);
    const rows = String(process.stdout.rows ?? 45);
    // OPEN_MIC_WINDOW tells Claude Code's Open Mic tools that the panel runs open-mic commands (window-note.ts)
    tmux("new-session", "-d", "-s", session, "-x", cols, "-y", rows, "-c", repo, "-e", "OPEN_MIC_WINDOW=1", opening.left);
    tmux("set", "-s", "escape-time", "10"); // Claude Code interrupts on Esc: no delay
    tmux("set", "-s", "default-terminal", "tmux-256color");
    tmux("set", "-s", "focus-events", "on"); // Claude Code asks for it
    tmux("set", "-as", "terminal-features", ",*:hyperlinks"); // keep Claude Code's file links clickable
    for (const [option, value] of WINDOW_STYLE) tmux("set", "-t", session, option, value);
    tmux("set", "-t", session, "@open_mic_where", opening.where);
    tmux("set", "-t", session, "@open_mic_agent", driverName(opening.driver ?? driver));
    tmux("set", "-t", session, "@open_mic_title", opening.title ? `${opening.title} · ${basename(repo)}` : basename(repo));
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
