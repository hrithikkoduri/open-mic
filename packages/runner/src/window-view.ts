// What the apl window's panel shows, worked out from facts about the repo and Runta (SPEC §5.10). Pure, so every stage
// can be tested; panel-app.ts gathers the facts.
import type { PlaygroundState } from "@agent-playground/core";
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
  };
  where: PanelView["where"];
  link?: string;
}

const spend = (f: WindowFacts) => `$${f.remote!.state.budget.spent_usd.toFixed(2)} of $${f.remote!.state.budget.limit_usd.toFixed(0)}`;
const pct = (r?: number) => (r === undefined ? "–" : `${Math.round(r * 100)}%`);

/**
 * Everything that is the user's to do now, in order: signing in and the key are both listed while both are pending
 * (Enter runs the first one with an apl command). Empty when nothing is theirs.
 */
function todos(f: WindowFacts): Todo[] {
  if (!f.playground) return [{ text: f.auditDone ? 'In Claude Code, say "test my agent in agent playground"' : 'In Claude Code, say "audit my agent in agent playground" (no account needed)' }];
  const out: Todo[] = [];
  if (f.signedIn === false) out.push({ text: "Sign in to Runta: a free account, $50 in credits", command: "apl login" });
  // The key stays listed until it is stored: before the config names the LLM (no command yet), and while it is checked.
  if (f.missingKeys?.length) out.push({ text: `Add the key for ${f.missingKeys.join(", ")}`, command: "apl keys" });
  else if (!f.configWritten) out.push({ text: "Add the key for your agent's LLM, once Claude Code finds which" });
  else if (f.missingKeys === undefined) out.push({ text: "Add the key for your agent's LLM", command: "apl keys" });
  if (f.remote?.asking) out.push({ text: `Answer Claude Code: ${f.remote.asking}. Keep going or stop?` });
  if (f.playgroundComputer && f.where === "your laptop" && !(f.remote?.stopped || f.remote?.state.status === "done"))
    out.push({ text: "Move Claude Code to the playground computer (this conversation comes with it)", command: "press c" });
  return out;
}

export function windowView(f: WindowFacts): PanelView {
  const todo = todos(f);
  const base = { playground: f.playground ?? "no playground yet", where: f.where, link: f.link, todo };
  if (!f.playground) return { ...base, stage: f.auditDone ? "Plan" : "Audit", headline: f.auditDone ? "audit done" : "not started", waiting: "" };
  if (!f.planWritten || !f.configWritten)
    return { ...base, stage: f.configWritten && todo.length ? "Keys" : "Plan", headline: "reading your agent", waiting: "Claude Code is reading your agent and writing the plan." };
  if (todo.some((t) => t.command === "apl login" || t.command === "apl keys")) return { ...base, stage: "Keys", headline: "plan ready", waiting: "" };
  if (!f.playgroundComputer)
    return {
      ...base,
      stage: "Agent computer",
      headline: f.agentComputer ? "trying your agent" : "plan ready",
      waiting: f.agentComputer ? "Claude Code is trying your agent: a scripted conversation, then one full pair." : "Claude Code sets up your agent's computer once you approve the plan.",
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
    stage: "Rounds",
    headline: last ? `round ${last.n} · ${spend(f)}` : "ready to start",
    waiting: last ? `Claude Code is fixing what round ${last.n} found.` : "Claude Code starts the first round.",
  };
}
