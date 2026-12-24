// What the open-mic window's panel shows, worked out from facts about the repo and Runta (SPEC §5.10). Pure, so every stage
// can be tested; panel-app.ts gathers the facts.
import type { Activity, AgentMove, PlaygroundState } from "@open-mic/core";
import type { PanelView, Todo } from "./panel.ts";

export interface WindowFacts {
  /** The repo's playground, if Claude Code has named one. */
  playground?: string;
  auditDone: boolean;
  planWritten: boolean;
  configWritten: boolean;
  /** undefined until checked with Runta. */
  signedIn?: boolean;
  /** Endpoint names with no stored key; undefined until checked. */
  missingKeys?: string[];
  agentComputer?: boolean;
  playgroundComputer?: boolean;
  /** The playground's state as the playground computer reports it (its progress page's /api/state). */
  remote?: {
    state: PlaygroundState;
    pairsPerRound: number;
    /** The rounds are over (the target met, or the user's cap). */
    stopped: boolean;
    /** The rounds paused on a question for the user (the budget, no progress): what Claude Code is asking about. */
    asking?: string;
    /** Claude Code there has started (it reported what it's doing, or rounds ran): the work lives there now. */
    started?: boolean;
  };
  where: PanelView["where"];
  link?: string;
  /** What is happening now and why: the laptop's activity file, or the playground computer's once Claude Code is there. */
  activity?: Activity;
  /** When this panel moved Claude Code to the playground computer; it may ask the user to log in there once. */
  movedAt?: string;
  /** A move Claude Code says is the user's (show_move): its question to answer, the plan to approve. */
  agentMove?: AgentMove;
  /** Claude Code is waiting for the plan to be confirmed in the plan form. */
  confirmAsked?: boolean;
}

const spend = (f: WindowFacts) => `$${f.remote!.state.budget.spent_usd.toFixed(2)} of $${f.remote!.state.budget.limit_usd.toFixed(0)}`;
const pct = (r?: number) => (r === undefined ? "–" : `${Math.round(r * 100)}%`);

/** Said before the config names the LLM: a step to come, not one to do now. */
export const KEY_LATER = "Add the key for your agent's LLM, once Claude Code finds which";

/**
 * Everything that is the user's to do now, in order: signing in and the key are both listed while both are pending
 * (Enter runs the first one with an open-mic command). Empty when nothing is theirs.
 */
export function todos(f: WindowFacts): Todo[] {
  // Claude Code's welcome asks where to start; the panel points there rather than giving its own words to type.
  if (!f.playground)
    return [
      {
        text: f.auditDone
          ? "In Claude Code, pick what to test, or say what must never go wrong"
          : "Answer Claude Code on the left: where to start (the audit is free, no account). In a new folder it first asks whether you trust it",
      },
    ];
  const out: Todo[] = [];
  if (f.activity?.link) out.push({ text: f.activity.link.text, command: "open link", url: f.activity.link.url });
  // A newer step reported after the move means the user answered, even if Claude Code didn't clear it.
  if (f.agentMove && !(f.activity && f.activity.at > f.agentMove.at)) out.push({ text: f.agentMove.text, why: f.agentMove.why });
  if (f.confirmAsked) out.push({ text: "Confirm the plan in the Plan tab below", why: "Claude Code is waiting for it; change what you like first" });
  if (f.signedIn === false) out.push({ text: "Sign in to Runta: a free account, $50 in credits", command: "open-mic login" });
  // The key stays listed until it is stored: before the config names the LLM (no command yet), and while it is checked.
  if (f.missingKeys?.length) out.push({ text: `Add the key for ${f.missingKeys.join(", ")}`, command: "open-mic keys" });
  else if (!f.configWritten) out.push({ text: KEY_LATER });
  else if (f.missingKeys === undefined) out.push({ text: "Add the key for your agent's LLM", command: "open-mic keys" });
  if (f.remote?.asking) out.push({ text: `Answer Claude Code: ${f.remote.asking}. Keep going or stop?` });
  // Claude Code moves there by itself after setup; this is for coming back later (reopening open-mic on the laptop).
  if (f.remote?.started && f.where === "your laptop" && !(f.remote.stopped || f.remote.state.status === "done"))
    out.push({ text: "Go back to Claude Code on the playground computer, where the work is", command: "press c" });
  if (f.movedAt && f.where === "the playground computer" && !(f.activity && f.activity.at > f.movedAt)) {
    out.push({
      text: 'Claude Code warns about "Bypass Permissions mode": choose Yes, I accept',
      why: "It runs commands there without asking, so the rounds don't stop for you. That's safe on this computer: it holds no keys (Runta adds them on the way out), its Runta key reaches only your agent's computer, your agent runs on a separate locked-down one, and every change lands on a branch you review in the pull request.",
    });
    out.push({ text: "If it asks you to log in, type /login", why: "once, so Claude Code can use your Claude account on that computer" });
  }
  return out;
}

/**
 * What Claude Code last said it was doing can be older than the round's end (it is reading the results, or its turn
 * ended): the panel then says what is true now, never "running" over a round that is done.
 */
function afterRound(f: WindowFacts): Activity | undefined {
  const r = f.remote?.state.rounds.at(-1);
  if (!r?.ended_at || r.status === "running" || !f.activity?.at || Date.parse(f.activity.at) >= Date.parse(r.ended_at)) return undefined;
  const passed = r.pairs.filter((p) => p.status === "done" && p.pass).length;
  const failed = r.pairs.filter((p) => p.status === "done" && !p.pass).length;
  const broke = r.pairs.filter((p) => p.status === "error").length;
  const what = r.token_saving ? (r.runta_saving ? "The token-saving check" : "The token round") : `Round ${r.n}`;
  return {
    now: `${what} finished: ${passed} passed, ${failed} did not${broke ? `, ${broke} couldn't run` : ""}`,
    why: "Claude Code reads the results next, then fixes what your agent got wrong",
    at: r.ended_at,
  };
}

export function windowView(f: WindowFacts): PanelView {
  const todo = todos(f);
  const closable = f.where === "the playground computer" && Boolean(f.remote?.started);
  const base = { playground: f.playground ?? "no playground yet", where: f.where, link: f.link, todo, closable, ...(f.activity && { now: afterRound(f) ?? f.activity }) };
  if (!f.playground) return { ...base, stage: f.auditDone ? "Plan" : "Audit", headline: f.auditDone ? "audit done" : "not started", waiting: "" };
  if (!f.planWritten || !f.configWritten)
    return { ...base, stage: f.configWritten && todo.length ? "Keys" : "Plan", headline: "reading your agent", waiting: "Claude Code is reading your agent and writing the plan." };
  if (todo.some((t) => t.command === "open-mic login" || t.command === "open-mic keys")) return { ...base, stage: "Keys", headline: "plan ready", waiting: "" };
  const moving = f.activity?.steps?.some((s) => !s.done);
  if (!f.playgroundComputer || moving)
    return {
      ...base,
      stage: "Runta",
      headline: moving ? "moving to Runta" : "plan ready",
      waiting: "Once you say start, Claude Code moves to Runta: your agent's computer and the playground computer, about a minute.",
    };

  const rounds = f.remote?.state.rounds.filter((r) => !r.token_saving) ?? [];
  const last = rounds.at(-1);
  const first = rounds.find((r) => r.core_pass_rate !== undefined);
  const latest = [...rounds].reverse().find((r) => r.core_pass_rate !== undefined);
  const metric =
    first && latest
      ? {
          label: "Pass",
          value: first === latest ? pct(first.core_pass_rate) : `${pct(first.core_pass_rate)} → ${pct(latest.core_pass_rate)}`,
          up: (latest.core_pass_rate ?? 0) > (first.core_pass_rate ?? 0),
        }
      : undefined;
  if (f.remote?.stopped || f.remote?.state.status === "done")
    return {
      ...base,
      metric,
      stage: "PR",
      headline: `${rounds.length} round${rounds.length === 1 ? "" : "s"} · $${f.remote.state.budget.spent_usd.toFixed(2)}`,
      waiting: "Claude Code writes the report and opens the pull request.",
    };
  if (last?.status === "running") {
    const done = last.pairs.filter((p) => p.status === "done" || p.status === "error" || p.status === "skipped").length;
    return {
      ...base,
      metric,
      stage: "Rounds",
      headline: `round ${last.n} · ${spend(f)}`,
      waiting: `Claude Code runs round ${last.n}.`,
      progress: { label: "Pairs", done, total: last.pairs.length || (f.remote?.pairsPerRound ?? 0) },
    };
  }
  return {
    ...base,
    metric,
    stage: last ? "Rounds" : "Runta",
    headline: last ? `round ${last.n} · ${spend(f)}` : "setting up your agent",
    waiting: last ? `Claude Code is fixing what round ${last.n} found.` : "Claude Code installs your agent on its computer, checks it can talk to it, runs one test, then starts the rounds.",
  };
}
