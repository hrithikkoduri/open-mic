// What the apl window's panel shows, worked out from facts about the repo and Runta (SPEC §5.10). Pure, so every stage
// can be tested; panel-app.ts gathers the facts.
import type { PlaygroundState } from "@agent-playground/core";
import type { PanelView } from "./panel.ts";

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
  remote?: { state: PlaygroundState; maxRounds: number; pairsPerRound: number; stopped: boolean };
  where: PanelView["where"];
  link?: string;
}

const pct = (r?: number) => (r === undefined ? "–" : `${Math.round(r * 100)}%`);

export function windowView(f: WindowFacts): PanelView {
  const base = { playground: f.playground ?? "no playground yet", where: f.where, link: f.link };
  if (!f.playground)
    return {
      ...base,
      stage: f.auditDone ? "Plan" : "Audit",
      headline: f.auditDone ? "audit done" : "not started",
      move: {
        yours: true,
        text: f.auditDone
          ? 'In Claude Code, say "test my agent in agent playground".'
          : 'In Claude Code, say "audit my agent in agent playground" (no account needed) or "test my agent in agent playground".',
      },
    };
  if (f.signedIn === false)
    return {
      ...base,
      stage: "Plan",
      headline: "reading your agent",
      move: { yours: true, text: "Sign in to Runta. It walks you through a free account ($50 in credits) and an API key.", command: "apl login" },
    };
  // The key can be added as soon as agent-playground.yaml names the agent's LLM, while Claude Code still writes the plan.
  if (f.configWritten && f.missingKeys?.length)
    return {
      ...base,
      stage: "Keys",
      headline: `${f.missingKeys.length} key${f.missingKeys.length === 1 ? "" : "s"} needed`,
      move: { yours: true, text: `Add the key for ${f.missingKeys.join(", ")}. It's checked, model included, before it's saved.`, command: "apl keys" },
    };
  if (!f.planWritten || !f.configWritten)
    return { ...base, stage: "Plan", headline: "reading your agent", move: { yours: false, text: "Nothing. Claude Code is reading your agent and writing the plan." } };
  if (!f.playgroundComputer)
    return {
      ...base,
      stage: "Agent computer",
      headline: f.agentComputer ? "trying your agent" : "plan ready",
      move: {
        yours: false,
        text: f.agentComputer
          ? "Nothing. Claude Code is trying your agent: a scripted conversation, then one full pair."
          : "Claude Code sets up your agent's computer once you approve the plan on the left.",
      },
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
  const failures = (last?.pairs ?? [])
    .filter((p) => p.pass === false && p.reason)
    .map((p) => p.reason!.split(/(?<=\.)\s/)[0].slice(0, 80))
    .slice(0, 4);
  const details = { metric, failures, link: f.link };

  if (f.remote?.stopped || f.remote?.state.status === "done")
    return {
      ...base,
      ...details,
      stage: "PR",
      headline: `${rounds.length} round${rounds.length === 1 ? "" : "s"} · $${f.remote.state.budget.spent_usd.toFixed(2)}`,
      move: { yours: false, text: "Nothing. Claude Code writes the report and opens the pull request." },
    };
  if (f.where === "your laptop")
    return {
      ...base,
      ...details,
      stage: "Rounds",
      headline: last ? `round ${last.n}` : "ready to start",
      move: { yours: true, text: "Move Claude Code to the playground computer. This conversation comes with it.", command: "press c" },
    };
  if (last?.status === "running") {
    const done = last.pairs.filter((p) => p.status === "done" || p.status === "error" || p.status === "skipped").length;
    return {
      ...base,
      ...details,
      stage: "Rounds",
      headline: `round ${last.n} of ${f.remote?.maxRounds ?? "?"}`,
      move: { yours: false, text: `Nothing. Claude Code runs round ${last.n}.` },
      progress: { label: "Pairs", done, total: last.pairs.length || (f.remote?.pairsPerRound ?? 0) },
    };
  }
  return {
    ...base,
    ...details,
    stage: "Rounds",
    headline: last ? `round ${last.n} of ${f.remote?.maxRounds ?? "?"}` : "ready to start",
    move: { yours: false, text: last ? `Nothing. Claude Code is fixing what round ${last.n} found.` : "Nothing. Claude Code starts the first round." },
  };
}
