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
import { auditTab, planTab, roundsTab, tabBar, TABS, type Listing, type PlanSummary, type Tab } from "./panel-tabs.ts";
import { failureList, lastPairs, roundSummaries } from "./panel-data.ts";
import { conversationView, taskView, type ConversationData } from "./panel-views.ts";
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
  /** The cursor in the Plan and Rounds tabs, and the view Enter opened (a task, or a failed pair's conversation). */
  const selected: Record<"Plan" | "Rounds", number> = { Plan: 0, Rounds: 0 };
  let open: { kind: "task"; id: string } | { kind: "pair"; round: number; task: string; persona: string } | undefined;
  let conversation: ConversationData | undefined;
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

  const rounds = () => facts.remote?.state.rounds ?? [];
  const personaName = (id: string) => plan?.personas.find((p) => p.id === id)?.name ?? id;

  const loadConversation = async () => {
    if (open?.kind !== "pair" || !progress) return;
    const q = new URLSearchParams({ t: progress.token, round: String(open.round), task: open.task, persona: open.persona });
    const res = await fetch(`${progress.base}/api/pair?${q}`);
    if (res.ok) conversation = (await res.json()) as ConversationData;
    draw();
  };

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
    const room = rows - 4; // tab bar (3 lines) and the key line
    const view = windowView(facts);
    let listing: Listing = { lines: [], items: [] };
    const o = open;
    if (o?.kind === "task") {
      const task = plan?.tasks.find((t) => t.id === o.id);
      const last = lastPairs(rounds()).get(o.id);
      listing.lines = task && plan ? taskView(task, plan, last && { pass: Boolean(last.pass), reason: last.reason, persona: personaName(last.persona_id) }, width) : [];
    } else if (o?.kind === "pair") {
      const title = `${plan?.tasks.find((t) => t.id === o.task)?.title ?? o.task} · round ${o.round}`;
      listing.lines = conversationView(conversation, title, personaName(o.persona), width);
    } else if (tab === "Now") listing.lines = renderPanel(view, { width, details });
    else if (tab === "Audit") listing.lines = auditTab(audit, width);
    else if (tab === "Plan") listing = planTab(plan, Object.fromEntries([...lastPairs(rounds())].map(([id, x]) => [id, x.pass])), width, selected.Plan);
    else listing = roundsTab(roundSummaries(rounds()), width, selected.Rounds);

    // Keep the cursor's row in view
    if (!open && (tab === "Plan" || tab === "Rounds") && listing.items.length) {
      const sel = Math.min(selected[tab], listing.items.length - 1);
      const line = listing.items[sel];
      if (line < scroll + 1) scroll = Math.max(0, line - 2);
      if (line >= scroll + room - 1) scroll = line - room + 3;
    }
    scroll = Math.max(0, Math.min(scroll, listing.lines.length - room));
    const shown = listing.lines.slice(scroll, scroll + room);
    while (shown.length < room) shown.push("");
    const more = listing.lines.length > room ? dim(`   ${scroll + room < listing.lines.length ? "↓ more" : "↑ top"}`) : "";
    const keysLine = open ? dim("esc back  ·  ↑↓ scroll") : tab === "Now" ? panelKeys(view, details) : listing.items.length ? dim("↑↓ pick  ·  enter open  ·  tab switch") : dim("tab switch");
    process.stdout.write(`\x1b[H\x1b[2J${[...tabBar(tab, width), ...shown].join("\n")}\n  ${keysLine}${more}`);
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
    const list = tab === "Plan" || tab === "Rounds" ? tab : undefined;
    const count = tab === "Plan" ? (plan?.tasks.length ?? 0) : tab === "Rounds" ? failureList(rounds()).length : 0;
    const enter = k === "\r" || k === "\n";
    if (k === "\t" || k === "\x1b[Z" || /^[1-4]$/.test(k)) {
      tab = /^[1-4]$/.test(k) ? TABS[Number(k) - 1] : TABS[(TABS.indexOf(tab) + (k === "\t" ? 1 : TABS.length - 1)) % TABS.length];
      open = undefined;
      scroll = 0;
    } else if (open && (k === "\x1b" || k === "\x1b[D" || k === "\x7f" || k === "q")) {
      open = undefined;
      conversation = undefined;
    } else if (k === "\x1b[B" || k === "j") {
      if (!open && list && count) selected[list] = Math.min(count - 1, selected[list] + 1);
      else scroll++;
    } else if (k === "\x1b[A" || k === "k") {
      if (!open && list && count) selected[list] = Math.max(0, selected[list] - 1);
      else scroll = Math.max(0, scroll - 1);
    } else if (enter && !open && tab === "Plan" && plan?.tasks[selected.Plan]) {
      open = { kind: "task", id: plan.tasks[selected.Plan].id };
      scroll = 0;
    } else if (enter && !open && tab === "Rounds" && failureList(rounds())[selected.Rounds]) {
      const f = failureList(rounds())[selected.Rounds];
      open = { kind: "pair", round: f.round, task: f.task_id, persona: f.persona_id };
      conversation = undefined;
      scroll = 0;
      void loadConversation();
    } else if (k === "?") details = !details;
    else if (k === "l" && facts.link) openInBrowser(facts.link);
    else if (enter && tab === "Now" && view.move.yours && view.move.command?.startsWith("apl ")) return runHere(view.move.command);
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
  every(3000, () => (open?.kind === "pair" && conversation?.live ? loadConversation() : undefined)); // a running pair, live
  setInterval(draw, 1000);
  draw();
}
