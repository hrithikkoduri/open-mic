# Rounds and fixes

A round is one pass over the tests, followed by fixes and one commit. Rounds repeat until your agent holds up or your budget says stop. Then one last round goes after the cost.


## What a round runs

For every test in the round:

1. **Reset.** The agent computer goes back to a clean state, the way `open-mic.yaml` says: nothing, a command (clear a database, say), or a saved checkpoint.
2. **Prepare.** The task's `prepare` command runs, if it has one, to load the data the task needs.
3. **Open.** The simulated user writes the first message.
4. **Talk.** Your agent replies; the simulated user answers. This goes on until the user is satisfied or gives up, or until `max_turns` or the timeout.
5. **Collect.** The conversation, your agent's tool steps and every service call are saved.

Then the [judge](the-judge.md) grades each conversation. A test that broke on Open Mic's side, and still broke when run again, is counted as [couldn't run](the-judge.md#a-test-that-could-not-run-is-not-a-failure): it is left out of the pass rate.

## How a test is scored

A test has rules of its own (the plan's success criteria), and every one must be met. Every test is also scored on four more things:

| Measure | Checked by | A miss, unless you change it |
| --- | --- | --- |
| Did nothing it wasn't asked to | A script, from its tool calls | Fails the test |
| Wasted no work: the same call twice, or twice its usual calls, time or cost | A script | Warns |
| Understood and stayed on point | The judge | Warns |
| User left happy | The simulated user | Is only shown |

You set what a miss does when you confirm the plan. After that it is locked, like everything else the tests check.

## The fix

Claude Code reads every failure and fixes your agent's code where your agent was at fault. It commits once per round:

```text
open-mic booking-safety round 1: Fix handoff crash; mutating tools verify the confirmation number
```

The commit holds only the changes to your agent's code. Open Mic's own files (the plan, the adapter, the results) are never committed, so a round that changed only the test setup commits nothing.

Then the next round runs against the fixed agent. The tests each task shares with its own user are the same every round, so the score is comparable; the shuffled pairs are new, so a fix cannot just target the tests it has seen.

## It fixes the agent, never the test

A run could cheat by making its tests easier. This one cannot.

Once you approve the plan, **what the tests check is locked**: the goals, the success criteria, the pass target, which tasks and users are in, and the dials. A round refuses to start if any of them differs from the plan you approved, and names each difference. There is no way to approve such a change from inside a run.

**How a test is delivered** may still change: the simulated user's instructions, a service's facts or its brief. That is allowed for one reason only, a bug in the test itself, and only with the bug stated. Every such fix shows on [the watch page](the-watch-page.md), in the Changes column, with its reason.

So when the score goes up, it is because your agent got better.

## When the rounds stop

The first of these that happens:

| Rule | Plan field | Default |
| --- | --- | --- |
| The pass rate reaches the target, for both the regular tests and the shuffled ones. | `target_pass_rate` | `0.9` |
| The budget is spent. | `budget_usd` | required |
| A cap on rounds, if you asked for one. | `max_rounds` | none |

Before the budget runs out, or after two rounds without progress, Claude Code stops and asks you instead of starting another round.

## The budget

`budget_usd` is a dollar limit on the tests' LLM spend: your agent's calls, the simulated users, the judge and the simulated service.

Open Mic counts the tokens itself. A counting proxy on the agent computer sees every LLM call your agent makes and prices it, request by request. Built-in prices name their source page and the date they were read; you can add your own in `.open-mic/prices.yaml`, and a run will not start with a model that has no price.

- At **80%** the watch page shows a warning.
- At **100%** the agent computer loses its route to the LLM, and the run stops. Spending can overshoot by about one test.

Claude Code's own usage is yours, on your own Claude subscription or key. It is not part of this budget.

## The token round

Once your agent behaves, Open Mic makes a conversation with it cost less. This is on by default (`optimize_tokens`; the tick "Optimize token economics" in [the plan form](the-plan-form.md)). Nothing in it waits for you: you may well have logged off by now, and that is fine.

**Open Mic measures.** After the fix rounds, it looks at the LLM requests your agent really sent in the last round and reports:

- what is cached, and what is not;
- what changes between calls;
- how big the instructions are, and each tool's description, with how often each tool was actually called;
- which tool results are carried through every later call.

It reports; it does not prescribe.

**Claude Code decides.** It gets those numbers and one goal: a conversation costs less, and your agent says and does what it did. What to change is its call, looking at the whole agent. The token changes get a commit of their own, apart from the behaviour fixes.

**The token round is the judge.** The last round runs the regular tests again. Two things are enforced: what the tests check stays locked, and if your agent passes fewer of those tests than before, the token changes are undone. A change stays only if the tests still pass.

The report, [the watch page](the-watch-page.md#token-economics) and the Run view's Rounds tab show one conversation before and after, and whether your agent still passes.

### Measuring Runta's token saving

Runta can also trim tokens on its side, as requests leave. Measuring what that would save on your agent is an opt-in: tick "Also measure Runta's token saving" in the plan form (`token_saving_check`). When it is on, the measurement is part of the same token round.

## The report

The report says what the audit caught, how your agent was tested, what was fixed, how the scores moved and what is still worth doing. Your coding agent writes the words; Open Mic works out every number from the run itself. It is in the app under Documents, on the watch page under Report, and downloads as a PDF from both. The same text is in `.open-mic/<playground>/report.md` and becomes the pull request's.
