// One round (SPEC §5.4): the round's core and fresh pairs, one at a time, with the budget enforced before each pair.
// Writes state.json after every pair, so round_status and the progress page see progress as it happens.
import { samplePairs, usualWork, type Plan, type PlaygroundRef, type PlaygroundState, type PriceTable, type Work } from "@open-mic/core";
import { PlayersAway } from "@open-mic/runta";
import { runPair, workOf, type AgentComputerLink, type ReplayedCall, type RunPairOptions } from "./run-pair.ts";
import { passRate, readPairRun, readState, runnerAlive, summarize, totalUsd, writeLiveTurns, writePairRun, writeState } from "./state.ts";
import { summarizeReplay } from "./token-saving.ts";

export interface RoundLink extends AgentComputerLink {
  /** Cuts the agent computer off from its LLM hosts (budget spent). */
  cutOff(): Promise<void>;
  /** Lets it reach its LLM hosts again: the user raised the budget after a cut-off. */
  reopen(): Promise<void>;
  /** Runta's token saving on or off for the agent computer. */
  setTokenSaving(on: boolean): Promise<void>;
  /** Send saved agent LLM requests again, as they were. */
  replay(ids: string[]): Promise<ReplayedCall[]>;
}

export interface RoundOptions extends RunPairOptions {
  playground: PlaygroundRef;
  round: number;
  plan: Plan;
  prices: PriceTable;
  link: RoundLink;
  /** This process's id, recorded so a second round can't start while this one runs. */
  pid?: number;
  /** Run at most this many pairs (core first): small rounds for trying things out. */
  max_pairs?: number;
  /** The token-saving check: the core pairs only, with Runta's token saving on (SPEC §5.5). */
  token_saving?: boolean;
  /** How long to wait before a test that broke on our side gets its second go. */
  retry_pause_ms?: number;
}

/** What a task usually takes the agent: the tests of it that passed in earlier rounds. */
function usualFor(playground: PlaygroundRef, state: PlaygroundState, round: number, taskId: string): Work | undefined {
  const passed = state.rounds
    .filter((r) => r.n < round)
    .flatMap((r) => r.pairs.filter((p) => p.task_id === taskId && p.pass).map((p) => ({ n: r.n, p })))
    .flatMap(({ n, p }) => {
      try {
        const run = readPairRun(playground, n, p.task_id, p.persona_id);
        return [workOf({ turns: run.turns, usd: run.costs.agent.usd })];
      } catch {
        return []; // its result file is gone
      }
    });
  return usualWork(passed);
}

export async function runRound({ playground, round, plan, prices, link, pid = process.pid, max_pairs, token_saving, retry_pause_ms = 8000, ...pairOptions }: RoundOptions) {
  const state = readState(playground, plan);
  const wasCutOff = state.status === "over_budget"; // the last round hit the budget; the user has raised it since
  if (state.status === "running" && runnerAlive(state.runner_pid) && state.runner_pid !== pid) throw new Error(`round ${state.rounds.at(-1)?.n} is still running (process ${state.runner_pid})`);
  if (state.rounds.some((r) => r.n === round && r.commit)) throw new Error(`round ${round} is already committed; start round ${round + 1}`);

  const { core, fresh } = samplePairs(plan, round);
  const entry = {
    n: round,
    status: "running" as const,
    started_at: new Date().toISOString(),
    ...(token_saving && { token_saving: true }),
    ...(token_saving && plan.token_saving_check && { runta_saving: true }),
    pairs: [...core, ...(token_saving ? [] : fresh)]
      .slice(0, max_pairs ?? Number.MAX_SAFE_INTEGER)
      .map((p) => ({ task_id: p.task_id, persona_id: p.persona_id, kind: p.kind, status: "queued" as const })),
    usd: 0,
  };
  state.rounds = [...state.rounds.filter((r) => r.n !== round), entry].sort((a, b) => a.n - b.n);
  state.status = "running";
  state.runner_pid = pid;
  writeState(playground, state);
  const current = () => state.rounds.find((r) => r.n === round)!;
  if (wasCutOff && state.budget.spent_usd < state.budget.limit_usd) await link.reopen();

  const stopForBudget = async () => {
    await link.cutOff();
    const r = current();
    for (const p of r.pairs) if (p.status === "queued") Object.assign(p, { status: "skipped", error: "budget spent" });
    Object.assign(r, { status: "over_budget", ended_at: new Date().toISOString() });
    state.status = "over_budget";
    state.runner_pid = undefined;
    writeState(playground, state);
  };

  try {
    if (token_saving && plan.token_saving_check) {
      // The measurement: the last round's own agent requests, saving off then on. Then the core pairs with saving
      // on, for whether the agent still passes.
      const last = state.rounds
        .filter((r) => !r.token_saving && r.status === "done")
        .sort((a, b) => a.n - b.n)
        .at(-1);
      const taskOf = new Map<string, string>();
      for (const p of last?.pairs.filter((x) => x.kind === "core" && x.status === "done") ?? []) {
        try {
          for (const id of readPairRun(playground, last!.n, p.task_id, p.persona_id).agent_call_ids ?? []) taskOf.set(id, p.task_id);
        } catch {
          // its result file is gone; the replay just has fewer calls
        }
      }
      // Each pass takes minutes and nothing else happens meanwhile: say which one is going.
      const measuring = (pass: "off" | "on") => {
        current().measuring = { pass, requests: taskOf.size };
        writeState(playground, state);
      };
      await link.setTokenSaving(false);
      measuring("off");
      const off = await link.replay([...taskOf.keys()]);
      await link.setTokenSaving(true);
      measuring("on");
      const on = await link.replay([...taskOf.keys()]);
      const replay = summarizeReplay(off, on, taskOf, prices);
      delete current().measuring;
      current().replay = replay;
      current().usd += replay.usd;
      state.budget.spent_usd += replay.usd;
      writeState(playground, state);
    }
    for (const summary of current().pairs) {
      if (summary.status !== "queued") continue; // nobody can play it (below)
      if (state.budget.spent_usd >= state.budget.limit_usd) return stopForBudget().then(() => state);
      summary.status = "running";
      writeState(playground, state);
      // A test that breaks on our side (the LLM provider failing our own calls, the link to the agent computer) is
      // not a result: it gets one more go before it is marked as one that could not run.
      for (let attempt = 1; ; attempt++) {
        try {
          const run = await runPair(link, plan, { task_id: summary.task_id, persona_id: summary.persona_id, kind: summary.kind }, prices, {
            ...pairOptions,
            usual: usualFor(playground, state, round, summary.task_id),
            onTurns: (turns) => writeLiveTurns(playground, round, summary.task_id, summary.persona_id, turns),
          });
          writePairRun(playground, round, run);
          Object.assign(summary, summarize(run));
          const usd = totalUsd(run);
          state.budget.spent_usd += usd;
          current().usd += usd;
          break;
        } catch (err) {
          if (err instanceof PlayersAway) {
            // Signed out, or the plan's limit: every test left would fail the same way.
            for (const p of current().pairs) if (p === summary || p.status === "queued") Object.assign(p, { status: "error", error: err.message.slice(0, 2000) });
            break;
          }
          if (attempt === 1) {
            await new Promise((r) => setTimeout(r, retry_pause_ms));
            continue;
          }
          Object.assign(summary, { status: "error", error: (err as Error).message.slice(0, 2000) });
          break;
        }
      }
      if (!state.budget.warned && state.budget.spent_usd >= 0.8 * state.budget.limit_usd) state.budget.warned = true;
      writeState(playground, state);
    }
  } finally {
    if (token_saving && plan.token_saving_check) await link.setTokenSaving(false);
  }
  if (state.budget.spent_usd >= state.budget.limit_usd) return stopForBudget().then(() => state);

  const r = current();
  Object.assign(r, { status: "done", ended_at: new Date().toISOString(), core_pass_rate: passRate(r.pairs, "core"), fresh_pass_rate: passRate(r.pairs, "fresh") });
  state.status = "fixing";
  state.runner_pid = undefined;
  writeState(playground, state);
  return state;
}
