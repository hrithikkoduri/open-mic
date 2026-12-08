// `apl panel`: the live panel in the apl window's right pane (SPEC §5.10). Gathers facts (the repo's files every second;
// Runta every 15–30 s; the playground computer's live state every 3 s), draws renderPanel, and takes keys:
// tab or 1–4 switch tabs (Now, Audit, Plan, Rounds), ↑↓ scroll, ? details, l open the link, enter run the move's apl
// command here, c move Claude Code to the playground computer.
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { nameProblem, planFile, playgroundsRoot, type PlaygroundRef, type PlaygroundState } from "@agent-playground/core";
import {
  account,
  computerName,
  configDir,
  endpointsFor,
  findAgentComputer,
  keyStatus,
  loadRuntaToken,
  localProgressLink,
  pinnedAgentComputer,
  PROGRESS_PORT,
  readAgentConfig,
  readPlan,
  remoteProgressLink,
} from "@agent-playground/runta";
import { openInBrowser } from "./onboarding.ts";
import { panelKeys, renderPanel } from "./panel.ts";
import { auditTab, planTab, roundsTab, tabBar, TABS, type PlanSummary, type RoundSummary, type Tab } from "./panel-tabs.ts";
import { dim, tilde } from "./style.ts";
import { windowView, type WindowFacts } from "./window-view.ts";

const tmux = (...args: string[]) => execFileSync("tmux", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const tmuxOk = (...args: string[]) => {
  try {
    return tmux(...args);
  } catch {
    return undefined;
  }
};

/** The repo's newest playground folder (named by start_playground, before its plan is written). */
function newestPlayground(repo: string): string | undefined {
  const root = playgroundsRoot(repo);
  if (!existsSync(root)) return undefined;
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !nameProblem(d.name))
    .map((d) => ({ name: d.name, at: statSync(join(root, d.name)).mtimeMs }))
    .sort((a, b) => b.at - a.at)[0]?.name;
}

/** Where the panel notes what went wrong, so a crash is never silent. */
const LOG = join(configDir(), "panel.log");
const note = (err: unknown) => {
  try {
    appendFileSync(LOG, `${new Date().toISOString()} ${(err as Error)?.stack ?? String(err)}\n`);
  } catch {
    // nowhere to write: the panel still keeps going
  }
};

export async function panelApp(repo: string) {
  process.on("uncaughtException", note);
  process.on("unhandledRejection", note);
  const facts: WindowFacts = {
    auditDone: false,
    planWritten: false,
    configWritten: false,
    where: tmuxOk("show", "-v", "@apl_where") === "the playground computer" ? "the playground computer" : "your laptop",
  };
  let details = false;
  let paused = false;
  let tab: Tab = "Now";
  let scroll = 0;
  let audit: string | undefined;
  let plan: PlanSummary | undefined;
  let progress: { base: string; token: string } | undefined;
  const pg = (): PlaygroundRef | undefined => (facts.playground ? { repo, name: facts.playground } : undefined);

  const local = () => {
    const named = newestPlayground(repo);
    if (named && named !== facts.playground) tmuxOk("set", "@apl_title", `${named} · ${basename(repo)}`); // the window's header
    facts.playground = named;
    facts.auditDone = existsSync(join(playgroundsRoot(repo), "audit.md"));
    facts.configWritten = existsSync(join(repo, "agent-playground.yaml"));
    facts.planWritten = Boolean(pg() && existsSync(planFile(pg()!)));
    const auditFile = join(playgroundsRoot(repo), "audit.md");
    audit = existsSync(auditFile) ? readFileSync(auditFile, "utf8") : undefined;
    if (facts.planWritten && !facts.remote) {
      try {
        plan = readPlan(pg()!);
      } catch {
        // mid-edit or invalid: keep the last plan shown
      }
    }
    try {
      loadRuntaToken();
      facts.signedIn = true;
    } catch {
      facts.signedIn = false;
    }
  };
  const keys = async () => {
    if (!facts.signedIn || !facts.configWritten || !pg()) return;
    const endpoints = endpointsFor(readAgentConfig(repo), pg());
    const stored = await keyStatus(
      account(),
      endpoints.map((e) => e.name),
    );
    facts.missingKeys = endpoints.filter((e) => !stored[e.name]).map((e) => e.name);
  };
  const computers = async () => {
    if (!facts.signedIn || !pg()) return;
    const acct = account();
    facts.agentComputer = Boolean(await findAgentComputer(acct, pg()!));
    const playgroundName = computerName("playground", pg()!);
    facts.playgroundComputer = (await acct.runta.runtimes.list(["running", "suspended", "paused"])).some((r) => r.name === playgroundName);
    if (facts.playgroundComputer && !progress) {
      const link = await remoteProgressLink(acct, pg()!);
      const url = new URL(link.url);
      progress = { base: url.origin, token: url.searchParams.get("t") ?? "" };
      facts.link = link.url;
    }
  };
  const remote = async () => {
    if (!progress || !pg()) return;
    const res = await fetch(`${progress.base}/api/state?t=${encodeURIComponent(progress.token)}`);
    if (!res.ok) return;
    const data = (await res.json()) as { state: PlaygroundState; stop?: unknown; pairs_per_round: { core: number; fresh: number }; stop_rules: { max_rounds: number } } & PlanSummary;
    plan = { goals: data.goals, tasks: data.tasks, personas: data.personas }; // the plan as it is on the playground computer, where the rounds change it
    facts.remote = { state: data.state, maxRounds: data.stop_rules.max_rounds, pairsPerRound: data.pairs_per_round.core + data.pairs_per_round.fresh, stopped: Boolean(data.stop) };
  };
  const every = (ms: number, job: () => Promise<void> | void) => {
    const run = () => Promise.resolve(job()).catch(() => undefined); // keep the last facts on a failed check
    void run();
    setInterval(run, ms);
  };

  /** The Plan tab's marks: each task's result in the latest round that has one. */
  const lastResults = (): Record<string, boolean | undefined> => {
    const rounds = facts.remote?.state.rounds.filter((r) => !r.token_saving) ?? [];
    const latest = [...rounds].reverse().find((r) => r.pairs.some((x) => x.pass !== undefined));
    return Object.fromEntries((latest?.pairs ?? []).filter((x) => x.kind === "core").map((x) => [x.task_id, x.pass]));
  };
  const roundSummaries = (): RoundSummary[] =>
    (facts.remote?.state.rounds.filter((r) => !r.token_saving) ?? []).map((r) => ({
      n: r.n,
      running: r.status === "running",
      core: r.core_pass_rate,
      fresh: r.fresh_pass_rate,
      failures: r.pairs.filter((x) => x.pass === false && x.reason).map((x) => x.reason!.split(/(?<=\.)\s/)[0]),
    }));

  const draw = () => {
    if (paused) return;
    try {
      drawNow();
    } catch (err) {
      note(err);
      process.stdout.write(`\x1b[H\x1b[2J\n  ${dim(`The panel hit an error and keeps going: ${(err as Error).message.slice(0, 80)}`)}\n  ${dim(`Details: ${tilde(LOG)}`)}`);
    }
  };
  const drawNow = () => {
    const width = process.stdout.columns ?? 46;
    const rows = process.stdout.rows ?? 30;
    const view = windowView(facts);
    const body =
      tab === "Now" ? renderPanel(view, { width, details }) : tab === "Audit" ? auditTab(audit, width) : tab === "Plan" ? planTab(plan, lastResults(), width) : roundsTab(roundSummaries(), width);
    const room = rows - 4; // tab bar (3 lines) and the key line
    scroll = Math.max(0, Math.min(scroll, body.length - room));
    const shown = body.slice(scroll, scroll + room);
    while (shown.length < room) shown.push("");
    const more = body.length > room ? dim(`   ↑↓ ${scroll + room < body.length ? "more" : "top"}`) : "";
    process.stdout.write(`\x1b[H\x1b[2J${[...tabBar(tab, width), ...shown].join("\n")}\n  ${tab === "Now" ? panelKeys(view, details) : dim("tab switch")}${more}`);
  };

  /** Runs the move's apl command in this pane, zoomed to the whole window for its wide screen (apl login, apl keys), then comes back. */
  const zoomed = () => tmuxOk("display", "-p", "-t", process.env.TMUX_PANE ?? "", "#{window_zoomed_flag}") === "1";
  const runHere = (command: string) => {
    paused = true;
    if (!zoomed()) tmuxOk("resize-pane", "-Z", "-t", process.env.TMUX_PANE ?? "");
    process.stdin.setRawMode(false);
    process.stdout.write("\x1b[?25h\x1b[H\x1b[2J");
    spawnSync(process.execPath, [process.argv[1], ...command.split(" ").slice(1)], { stdio: "inherit", cwd: repo });
    process.stdout.write(`\n  ${dim("Press any key to go back to the panel.")}`);
    process.stdin.setRawMode(true);
    process.stdin.once("data", () => {
      if (zoomed()) tmuxOk("resize-pane", "-Z", "-t", process.env.TMUX_PANE ?? "");
      paused = false;
      process.stdout.write("\x1b[?25l");
      local();
      void keys().then(draw);
      draw();
    });
  };

  /** Moves Claude Code (the window's left pane) to the playground computer: apl connect in its place. */
  const handOff = () => {
    const left = tmuxOk("list-panes", "-F", "#{pane_index} #{pane_id}")
      ?.split("\n")
      .find((l) => l.startsWith("0 "))
      ?.split(" ")[1];
    if (!left || !pg()) return;
    tmuxOk("respawn-pane", "-k", "-t", left, `${process.execPath} ${process.argv[1]} connect ${pg()!.name} --in-window`);
    tmuxOk("set", "@apl_where", "the playground computer");
    tmuxOk("select-pane", "-t", left);
    facts.where = "the playground computer";
    draw();
  };

  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding("utf8");
  process.stdout.write("\x1b[?25l");
  process.stdin.on("data", (k: string) => {
    if (paused) return;
    const view = windowView(facts);
    if (k === "\t" || k === "\x1b[Z") {
      tab = TABS[(TABS.indexOf(tab) + (k === "\t" ? 1 : TABS.length - 1)) % TABS.length];
      scroll = 0;
    } else if (/^[1-4]$/.test(k)) {
      tab = TABS[Number(k) - 1];
      scroll = 0;
    } else if (k === "\x1b[B" || k === "j") scroll++;
    else if (k === "\x1b[A" || k === "k") scroll = Math.max(0, scroll - 1);
    else if (k === "?") details = !details;
    else if (k === "l" && facts.link) openInBrowser(facts.link);
    else if ((k === "\r" || k === "\n") && view.move.yours && view.move.command?.startsWith("apl ")) return runHere(view.move.command);
    else if (k === "c" && facts.playgroundComputer && facts.where === "your laptop") return handOff();
    else if (k === "\u0003") {
      process.stdout.write("\x1b[?25h");
      process.exit(0);
    }
    draw();
  });
  process.stdout.on("resize", draw);

  // On the playground computer itself the setup is done and its key reaches only the agent computer: the panel follows
  // the rounds through the progress page this computer serves.
  const here = localProgressLink();
  if (pinnedAgentComputer() && here) {
    Object.assign(facts, { where: "the playground computer", signedIn: true, missingKeys: [], agentComputer: true, playgroundComputer: true, link: here.url });
    progress = { base: `http://127.0.0.1:${PROGRESS_PORT}`, token: new URL(here.url).searchParams.get("t") ?? "" };
    every(1000, () => {
      local();
      facts.signedIn = true;
    });
  } else {
    every(1000, local);
    every(30_000, keys);
    every(15_000, computers);
  }
  every(3000, remote);
  setInterval(draw, 1000);
  draw();
}
