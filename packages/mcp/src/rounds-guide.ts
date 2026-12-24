// rounds_guide (SPEC §2 step 4, §5.4): the first call of Claude Code on the playground computer. It returns the
// numbers to show the user and how to run the rounds on its own once they say yes.
import { MESSAGE_STYLE } from "./window-note.ts";
import { playgroundBranch, reportTextPath, samplePairs, type PlaygroundRef } from "@open-mic/core";
import { existsSync, readFileSync } from "node:fs";
import { GITHUB_FILE, localProgressLink, readPlan, type PlaygroundGithub } from "@open-mic/runta";
import { readState, roundCost, whyStop } from "@open-mic/runner";
import { nextAfterStop } from "./stop-next.ts";

const pct = (x: number) => `${Math.round(x * 100)}%`;

/**
 * The PR step, with plain git and gh (SPEC §5.8), as Runta's GitHub app when the user connected it, else as the user (their
 * laptop's gh login, a Runta secret). Either way Runta's gateway adds the key to this computer's requests; only a stub is here. Runta gets the credit: the body opens with
 * "Tested and fixed on Runta" and the PR carries the tested-on-runta label. The title just says what changed.
 */
export function prSteps(pg: PlaygroundRef, github: PlaygroundGithub | undefined, progressLink?: string): string {
  if (!github)
    return "8. There is no PR for this playground (no GitHub remote, or the user skipped GitHub): tell the user the fixes are saved, and that Open a pull request in the app opens one whenever they want.";
  const repo = `${github.owner}/${github.name}`;
  const branch = playgroundBranch(pg.name);
  return [
    `8. Open the PR on ${repo}, into ${github.base_branch}:`,
    `   - git push -u origin ${branch}`,
    `   - gh label create tested-on-runta -R ${repo} --color 5319E7 --description "Tested and fixed against simulated users on Runta" 2>/dev/null || true`,
    `   - write the body to a file outside the repo (/tmp): first line "Tested and fixed on [Runta](https://runta.com) against simulated users.", then the report from ${reportTextPath(pg.name)}${progressLink ? `, then "Every conversation and verdict: ${progressLink}"` : ""}`,
    `   - gh pr create -R ${repo} --base ${github.base_branch} --head ${branch} --label tested-on-runta --title "<what changed, in a few plain words>" --body-file <that file>`,
    `   The pull request holds the fixes to the agent's code and nothing else: never git add open-mic.yaml, .open-mic/ or the report. If the branch has no commit of its own (no fix to the agent was needed), there is no PR: tell the user the result and that nothing in their agent had to change.`,
    ...(github.fork_of
      ? [
          `   ${repo} is the user's fork of ${github.fork_of}, which isn't theirs. The PR goes into ${repo} and nowhere else: always pass -R ${repo}, and never open one on ${github.fork_of} (the user can send it there from the app).`,
        ]
      : []),
    ...(github.via === "runta" ? ["   git and gh here are Runta's GitHub app: the PR is opened by Runta. Don't sign gh in as anyone."] : []),
    `   If a PR from ${branch} is already open (gh pr list -R ${repo} --head ${branch}), push and update its body with gh pr edit instead. Give the user the PR link.`,
  ].join("\n");
}

export function roundsGuide(pg: PlaygroundRef) {
  const plan = readPlan(pg);
  const state = readState(pg, plan);
  const { core, fresh } = samplePairs(plan, 1);
  const stop = whyStop(state, plan);
  const started = state.rounds.length > 0;
  const link = localProgressLink();
  const github = existsSync(GITHUB_FILE) ? (JSON.parse(readFileSync(GITHUB_FILE, "utf8")) as PlaygroundGithub) : undefined;
  const brief = {
    playground: pg.name,
    ...(link?.playground === pg.name && { progress_page: link.url }),
    branch: playgroundBranch(pg.name),
    pull_request: github ? `at the end, into ${github.owner}/${github.name} ${github.base_branch}` : "none: no GitHub repo connected",
    goals: plan.goals.map((g) => g.text),
    tasks: plan.tasks.map((t) => `${t.id}: ${t.title}`),
    personas: plan.personas.map((p) => `${p.id}: ${p.name}`),
    pairs_per_round: { core: core.length, fresh: fresh.length, note: "core pairs are the same every round; fresh pairs are new each round" },
    stop_rules: {
      target: `core and fresh pass rates both at least ${pct(plan.target_pass_rate)}`,
      rounds: plan.max_rounds
        ? `at most ${plan.max_rounds} (the user's cap)`
        : "no fixed number: rounds go on until the target is met; you ask the user before the budget runs out, and after two rounds without progress",
      budget_usd: plan.budget_usd,
      spent_usd: state.budget.spent_usd,
      ...(roundCost(state) !== undefined && { round_usd: Math.round(roundCost(state)! * 100) / 100 }),
    },
    after_the_rounds: [
      plan.optimize_tokens
        ? `token economics (optimize_tokens): token_findings measures what the agent really sent in the last round, you make a conversation cost less as you judge best, and, only if you change something, the ${core.length} core tests run once more to show before and after and to check the agent still passes`
        : "token economics: off (optimize_tokens: false)",
      ...(plan.token_saving_check ? ["Runta's own token saving is measured in that last round too (token_saving_check): the last requests sent again with it off and on"] : []),
    ],
    rounds_so_far: state.rounds.map((r) => ({
      n: r.n,
      status: r.status,
      commit: r.commit,
      core_pass_rate: r.core_pass_rate,
      fresh_pass_rate: r.fresh_pass_rate,
      usd: r.usd,
      ...(r.token_saving && { token_saving_check: true }),
    })),
    ...(stop && { stop }),
  };
  const talkFirst = started
    ? "Rounds have already run, so the user already said yes. Tell them in two or three lines where it stands (last round, pass rates, spend) and carry on from the next step without asking again."
    : [
        "The user said start on the laptop: that was their yes, so don't ask again. Talk first, in one short message:",
        "- that you're on the playground computer now, so the work keeps going if their laptop sleeps;",
        "- the progress page link, to watch every test conversation;",
        "- what happens next: you install their agent on its locked computer, check you can talk to it, run one test, then the rounds;",
        "- the numbers: tasks, simulated users, and pairs per round (core and fresh);",
        "- how long it runs: rounds go on until the target pass rate is met, with no fixed number; what a round likely costs (the pairs per round times the cost of the run_pair from the laptop, if you know it) and so about how many rounds the budget covers; and that you'll ask before the budget runs out, or if two rounds in a row bring no progress;",
        "- the token-saving check after the rounds, if the plan has it;",
        "- that it ends with a PR (where it goes), if there is a GitHub repo.",
        'Then go, without asking: setup_agent_computer (installs their agent on its locked computer; on a failure, fix the cause and run it again) → try_pair with two or three scripted lines (proves you can talk to the agent) → run_pair on one core pair. Say first that the testing works end to end (a whole conversation ran and was judged), then how the agent did, as its own line ("your agent did not pass this one: …" is a finding for the rounds, not a problem with the test). Show its transcript in a few lines, the verdict, and what it measured: "this test cost $X, so a round costs about $Y and the $<budget> budget covers about N rounds". Then start the rounds.',
        "If the user asks for a change at any point, edit the plan, run check_plan, show what changed, and carry on.",
        MESSAGE_STYLE,
      ].join("\n");
  const loop = [
    'Run the rounds on your own; don\'t ask between rounds. Call show_status at the start of each step ("Round 2: 7 of 12 tests", "Fixing what round 1 found: the agent cancels without asking").',
    "1. start_round n (n starts at 1), then round_status (wait_s 600) again and again until its round.status is done. That is the only way to wait: stay in your turn, never tell the user you'll pick up later, and never wait with a shell command or by counting result files (a test that could not run writes none, so such a wait never ends). Between calls, one short line on progress is enough.",
    "2. For each failed pair, get_result and read the whole run. Fix by blame: agent → the agent's code or prompts; simulator or fake_service → how the test is delivered (the simulated user's instructions, the task's opening, hidden details and service facts, a service's brief); harness → tell the user, it is our bug.",
    "   Each test is also scored on what the plan's scoring says (verdict.score). A miss marked must fails the test like a broken criterion: a change nobody asked for is the agent's, and its `at` is the step that made it. A miss marked warn doesn't fail it: tell the user in a few words, fix it when the cause is plain in code you are already in, and never risk a passing test for it.",
    "   You fix the agent, never the test. What a test checks is the user's and is locked since they approved the plan: goals, success criteria, the pass target, which tasks and users are in, the dials. Never edit them, never to make a result pass and never because a criterion looks too strict: start_round refuses a plan where any differs from what was approved. If you think a criterion is wrong, leave it, leave the agent's result as the judge gave it, do not bend the agent to satisfy it, and name it in the report for the user to decide.",
    "   A change to a test's delivery is only ever a fix for a bug in the test (the simulated user gave away a detail it should hold back, a service answered against its facts). It must leave the test at least as hard for the agent. Pass the bug each change fixes as test_fix_why on the next start_round: the user sees it on the watch page.",
    "   A pair with status error could not run (the LLM provider failed our own calls, or our setup broke): it is not a result. Say 'N tests couldn't run' and why, never count it as the agent failing, and change nothing in the agent for it.",
    "3. Run the agent's own tests if it has them.",
    "4. commit_round n with one line on what you fixed. It commits the agent's code only (the plan, the adapter and the rest of .open-mic/ are never committed) and syncs the agent computer, so round n+1 tests the fixes. Never run git add or git commit yourself.",
    "5. Back to 1 with n+1. When round_status reports a stop, do what its next says: the target met ends the rounds; the budget running low or two rounds without progress are questions for the user (AskUserQuestion, with the cost), never yours to answer.",
    "6. If round_status says the token round is due (the plan's optimize_tokens): the behaviour fixes are over, now make a conversation cost less. Call token_findings: it measures what the agent really sent. What to change is yours to judge, from those numbers and the agent's code (the skill has a section on it); the user is away, so decide and don't ask. Commit with commit_round and token_fixes: true, then start_round with the next round number and token_saving: true and round_status until done. That round runs the core tests again on the changed code, so the report can say what a conversation cost before and after; if the agent passes fewer tests than before, round_status tells you to undo the changes. If the plan also has token_saving_check, the same round first measures Runta's own token saving; make no fixes for that part.",
    `7. Then write_report without words, read what it answers, and call it again with words: what the audit caught, what was wrong and is fixed, what is left. It makes the report the user keeps (in the app, on the watch page, as a PDF) and ${reportTextPath(pg.name)}, the pull request's text. Neither is committed.`,
    prSteps(pg, github, link?.playground === pg.name ? link.url : undefined),
    "9. Tell the user the result in a few lines, with the PR link. End with: both computers stay up on Runta until they run open-mic shutdown (Commands tab), which deletes them and the stored keys.",
    "Otherwise ask the user only when a fix needs a decision that is theirs (a product rule the plan doesn't settle).",
  ].join("\n");
  const over = stop ? `${nextAfterStop(stop, state, plan)}\n\n` : "";
  return { ...brief, guide: `${over}${talkFirst}\n\n${loop}` };
}
