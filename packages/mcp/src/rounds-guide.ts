// rounds_guide (SPEC §2 step 4, §5.4): the first call of Claude Code on the playground computer. It returns the
// numbers to show the user and how to run the rounds on its own once they say yes.
import { playgroundBranch, samplePairs, type PlaygroundRef } from "@agent-playground/core";
import { localProgressLink, readPlan } from "@agent-playground/runta";
import { readState, whyStop } from "@agent-playground/runner";

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function roundsGuide(pg: PlaygroundRef) {
  const plan = readPlan(pg);
  const state = readState(pg, plan);
  const { core, fresh } = samplePairs(plan, 1);
  const stop = whyStop(state, plan);
  const started = state.rounds.length > 0;
  const link = localProgressLink();
  const brief = {
    playground: pg.name,
    ...(link?.playground === pg.name && { progress_page: link.url }),
    branch: playgroundBranch(pg.name),
    goals: plan.goals.map((g) => g.text),
    tasks: plan.tasks.map((t) => `${t.id}: ${t.title}`),
    personas: plan.personas.map((p) => `${p.id}: ${p.name}`),
    pairs_per_round: { core: core.length, fresh: fresh.length, note: "core pairs are the same every round; fresh pairs are new each round" },
    stop_rules: {
      target: `core and fresh pass rates both at least ${pct(plan.target_pass_rate)}`,
      max_rounds: plan.max_rounds,
      budget_usd: plan.budget_usd,
      spent_usd: state.budget.spent_usd,
    },
    rounds_so_far: state.rounds.map((r) => ({ n: r.n, status: r.status, commit: r.commit, core_pass_rate: r.core_pass_rate, fresh_pass_rate: r.fresh_pass_rate, usd: r.usd })),
    ...(stop && { stop }),
  };
  const talkFirst = started
    ? "Rounds have already run, so the user already said yes. Tell them in two or three lines where it stands (last round, pass rates, spend) and carry on from the next step without asking again."
    : [
        "The user has just connected. Talk first, in one short message:",
        "- what this playground checks (the goals), in plain words;",
        "- the numbers: tasks, personas, and pairs per round (core and fresh);",
        "- the stop rules: the target pass rate, max rounds, and the budget;",
        "- the progress page link, if there is one.",
        'Then ask one question: "Start the rounds, or change something first?" If they ask for changes, edit the plan, run check_plan, show what changed, and ask again.',
      ].join("\n");
  const loop = [
    "Once they say yes, run on your own; don't ask again between rounds:",
    "1. start_round n (n starts at 1), then round_status until the round is done.",
    "2. For each failed pair, get_result and read the whole run. Fix by blame: agent → the agent's code or prompts; simulator or fake_service → the plan (persona, task, brief); harness → tell the user, it is our bug.",
    "3. Run the agent's own tests if it has them.",
    "4. commit_round n with one line on what you fixed. It syncs the agent computer, so round n+1 tests the fixes.",
    "5. Back to 1 with n+1, until round_status says the rounds are over (target met, max rounds, or budget spent).",
    "6. Then write_report, write AGENT_PLAYGROUND_REPORT.md from it in plain words, commit it, and tell the user the result in a few lines.",
    "Stop and ask the user only when a fix needs a decision that is theirs (a product rule the plan doesn't settle), or a failure you can't fix keeps coming back.",
  ].join("\n");
  return { ...brief, guide: `${stop ? `The rounds are over: ${stop.detail}. Write the report if it isn't written yet, and tell the user.\n\n` : ""}${talkFirst}\n\n${loop}` };
}
