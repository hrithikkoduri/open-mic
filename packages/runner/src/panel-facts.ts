// What the open-mic panel knows, kept fresh (SPEC §5.10): the repo's files every second; Runta (sign-in, keys, computers)
// every 15–30 s; and, once the playground computer exists, the live state its progress page serves every 3 s.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import {
  activePlan,
  handoffFile,
  nameProblem,
  planFile,
  playedBy,
  playgroundsRoot,
  readActivity,
  readConfirm,
  readMove,
  type Activity,
  type AgentMove,
  type Plan,
  type PlanConfirm,
  type PlaygroundRef,
  type PlaygroundState,
} from "@open-mic/core";
import {
  account,
  computerName,
  endpointsFor,
  findAgentComputer,
  keyStatus,
  loadRuntaToken,
  localProgressLink,
  pinnedAgentComputer,
  PROGRESS_PORT,
  readAgentConfig,
  readWholePlan,
  remoteProgressLink,
} from "@open-mic/runta";
import type { PlanSummary } from "./panel-tabs.ts";
import type { WindowFacts } from "./window-view.ts";

export const tmuxOk = (...args: string[]) => {
  try {
    return execFileSync("tmux", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return undefined;
  }
};

/** The repo's newest playground folder (named by start_playground, before its plan is written). */
export function newestPlayground(repo: string): string | undefined {
  const root = playgroundsRoot(repo);
  if (!existsSync(root)) return undefined;
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !nameProblem(d.name))
    .map((d) => ({ name: d.name, at: statSync(join(root, d.name)).mtimeMs }))
    .sort((a, b) => b.at - a.at)[0]?.name;
}

export interface Watch {
  facts: WindowFacts;
  /** setup_playground_computer finished in this window: the panel moves Claude Code there. */
  handoff?: { playground: string; at: string };
  audit?: string;
  plan?: PlanSummary;
  /** The plan as written, switched-off tasks and users included: what the plan form edits. */
  wholePlan?: Plan;
  /** Claude Code asked for the plan to be confirmed in the plan form (confirm_plan), and is waiting. */
  confirm?: PlanConfirm;
  /** The progress page to read live state and conversations from, once the playground computer exists. */
  progress?: { base: string; token: string };
  pg(): PlaygroundRef | undefined;
  /** Check the keys again now (after open-mic login or open-mic keys ran in the panel). */
  refresh(): Promise<void>;
}

export function watchPlayground(repo: string): Watch {
  const w: Watch = {
    facts: { auditDone: false, planWritten: false, configWritten: false, where: tmuxOk("show", "-v", "@open_mic_where") === "the playground computer" ? "the playground computer" : "your laptop" },
    pg: () => (w.facts.playground ? { repo, name: w.facts.playground } : undefined),
    refresh: async () => {
      local();
      await keys().catch(() => undefined);
    },
  };
  const f = w.facts;
  f.movedAt = tmuxOk("show", "-v", "@open_mic_moved_at") || undefined; // set when this window moved Claude Code to the playground computer

  const local = () => {
    const named = newestPlayground(repo);
    if (named && named !== f.playground) tmuxOk("set", "@open_mic_title", `${named} · ${basename(repo)}`); // the window's header
    f.playground = named;
    const auditFile = join(playgroundsRoot(repo), "audit.md");
    f.auditDone = existsSync(auditFile);
    w.audit = f.auditDone ? readFileSync(auditFile, "utf8") : undefined;
    f.configWritten = existsSync(join(repo, "open-mic.yaml"));
    if (f.where === "your laptop") {
      f.activity = readActivity(repo); // on the playground computer, its own (remote) wins
      f.agentMove = readMove(repo);
    }
    try {
      w.handoff = existsSync(handoffFile(repo)) ? JSON.parse(readFileSync(handoffFile(repo), "utf8")) : undefined;
    } catch {
      w.handoff = undefined; // mid-write
    }
    f.planWritten = Boolean(w.pg() && existsSync(planFile(w.pg()!)));
    if (f.planWritten && !f.remote) {
      try {
        w.wholePlan = readWholePlan(w.pg()!);
        const plan = activePlan(w.wholePlan);
        w.plan = { ...plan, played: playedBy(plan), freshPerRound: plan.fresh_per_round, target: plan.target_pass_rate };
      } catch {
        // mid-edit or invalid: keep the last plan shown
      }
    }
    const confirm = readConfirm(repo);
    w.confirm = confirm && !confirm.confirmed_at && !confirm.change_requested_at && confirm.playground === f.playground && w.wholePlan ? confirm : undefined;
    f.confirmAsked = Boolean(w.confirm);
    try {
      loadRuntaToken();
      f.signedIn = true;
    } catch {
      f.signedIn = false;
      f.missingKeys = undefined; // unknown until signed in
    }
  };
  const keys = async () => {
    if (!f.signedIn || !f.configWritten || !w.pg()) return;
    const endpoints = endpointsFor(readAgentConfig(repo), w.pg());
    const stored = await keyStatus(
      account(),
      endpoints.map((e) => e.name),
    );
    f.missingKeys = endpoints.filter((e) => !stored[e.name]).map((e) => e.name);
  };
  const computers = async () => {
    if (!f.signedIn || !w.pg()) return;
    const acct = account();
    f.agentComputer = Boolean(await findAgentComputer(acct, w.pg()!));
    const playgroundName = computerName("playground", w.pg()!);
    f.playgroundComputer = (await acct.runta.runtimes.list(["running", "suspended", "paused"])).some((r) => r.name === playgroundName);
    if (f.playgroundComputer && !w.progress) {
      const link = await remoteProgressLink(acct, w.pg()!);
      const url = new URL(link.url);
      w.progress = { base: url.origin, token: url.searchParams.get("t") ?? "" };
      f.link = link.url;
    }
  };
  const remote = async () => {
    if (!w.progress || !w.pg()) return;
    const res = await fetch(`${w.progress.base}/api/state?t=${encodeURIComponent(w.progress.token)}`);
    if (!res.ok) return;
    const data = (await res.json()) as {
      state: PlaygroundState;
      stop?: { reason: string; detail: string };
      pairs_per_round: { core: number; fresh: number };
      stop_rules?: { target_pass_rate: number };
      activity?: Activity;
      move?: AgentMove;
    } & PlanSummary;
    if (f.where === "the playground computer") {
      f.activity = data.activity;
      f.agentMove = data.move;
    }
    w.plan = { goals: data.goals, tasks: data.tasks, personas: data.personas, played: data.played, freshPerRound: data.pairs_per_round.fresh, target: data.stop_rules?.target_pass_rate }; // the plan as it is on the playground computer, where the rounds change it
    const over = data.stop?.reason === "target_met" || data.stop?.reason === "max_rounds";
    f.remote = {
      state: data.state,
      pairsPerRound: data.pairs_per_round.core + data.pairs_per_round.fresh,
      stopped: over,
      asking: data.stop && !over ? data.stop.detail : undefined,
      started: Boolean(data.activity) || data.state.rounds.length > 0,
    };
  };
  const every = (ms: number, job: () => Promise<void> | void) => {
    const run = () => Promise.resolve(job()).catch(() => undefined); // keep the last facts on a failed check
    void run();
    setInterval(run, ms);
  };

  // On the playground computer itself the setup is done and its key reaches only the agent computer: the panel follows
  // the rounds through the progress page this computer serves.
  const here = localProgressLink();
  if (pinnedAgentComputer() && here) {
    Object.assign(f, { where: "the playground computer", missingKeys: [], agentComputer: true, playgroundComputer: true, link: here.url });
    w.progress = { base: `http://127.0.0.1:${PROGRESS_PORT}`, token: new URL(here.url).searchParams.get("t") ?? "" };
    every(1000, () => {
      local();
      f.signedIn = true;
    });
  } else {
    every(1000, local);
    every(30_000, keys);
    every(15_000, computers);
  }
  every(3000, remote);
  return w;
}
