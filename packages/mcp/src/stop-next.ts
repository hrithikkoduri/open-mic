// What Claude Code does when round_status or start_round reports a stop (SPEC §5.4): the target met ends the rounds;
// the budget running out or two rounds without progress are questions for the user, asked with the cost, never
// answered by Claude Code itself.
import type { Plan, PlaygroundState } from "@open-mic/core";
import { tokenSavingDue, type Stop } from "@open-mic/runner";

const dollars = (x: number) => `$${Math.max(1, Math.ceil(x))}`;

export function nextAfterStop(stop: Stop, state: PlaygroundState, plan: Plan): string {
  const nextRound = Math.max(0, ...state.rounds.map((r) => r.n)) + 1;
  const round = stop.round_usd;
  const finish = tokenSavingDue(state, plan)
    ? `call token_findings and follow its next: if it leads to a cost fix, commit it and run the token round (start_round with round ${nextRound} and token_saving: true, then round_status); with nothing to fix, skip the token round. Then write_report`
    : "write_report";
  const report = "write the report from it in plain words (rounds_guide step 7 says where; it is the pull request's text, never committed), and tell the user the result";
  if (stop.reason === "target_met" || stop.reason === "max_rounds") return `The rounds are over (${stop.detail}). Make no untested fixes: ${finish}, ${report}.`;
  const failing = "say how many tasks still fail and why, in a line or two";
  if (stop.reason === "no_progress")
    return [
      `Stop and ask the user (${stop.detail}): ${failing}, and that more rounds may not help.`,
      `AskUserQuestion with "Keep going${round ? ` (about ${dollars(round)} a round)` : ""}" and "Stop and write the report".`,
      `Keep going: start_round ${nextRound} with keep_going: true. Stop: ${finish}, ${report}.`,
    ].join(" ");
  const add = round ? 2 * round : plan.budget_usd / 2;
  return [
    `Stop and ask the user before spending more (${stop.detail}): ${failing}.`,
    `AskUserQuestion with "Add ${dollars(add)} (about ${round ? 2 : "a few"} more rounds)" and "Stop and write the report".`,
    `Add: raise budget_usd in the plan by that amount, run check_plan, then start_round ${nextRound}. Stop: write_report (no budget is left for the token-saving check), ${report}.`,
  ].join(" ");
}
