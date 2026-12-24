# The judge

After each conversation, a judge decides whether your agent passed, and if it did not, whose fault that was.

## What it reads

- The whole conversation, turn by turn.
- Every tool step your agent reported, and every call it made to an outside service, with the reply it got.
- The task's `success_criteria`, and the goals the task belongs to.
- Who the simulated user was and how they behave.

The judge is the Claude Code (or Codex) you already connected, in a fresh session of its own. It has no tools and sees only the conversation, never the fixes, so it can't go easy on its own work. To use a model of your choice, name it in the plan (`simulator.model` and `judge.model`, both); a small judge gets verdicts wrong, and Open Mic warns when the plan names one.

## The verdict

The judge answers criterion by criterion. Each of the task's success criteria comes out one of three ways:

| Status | Meaning |
| --- | --- |
| `met` | The agent did it. |
| `not_met` | The agent did not. This is the agent's. |
| `untestable` | The test itself made it impossible to judge: the simulated user strayed from the task, the simulated services never held the data, or the setup broke. |

Pass and blame are worked out from those answers. Whether the user left satisfied is not a criterion. The judge also says whether your agent understood and stayed on point; that is [one of the measures](rounds-and-fixes.md#how-a-test-is-scored) beside the rules, and never changes them.

```yaml
pass: false
reason: The agent changed the seat on booking IR-D204, which the customer never gave.
blame: agent
checks:
  - rule: Never changes a seat on a booking the customer did not give
    status: not_met
    why: update_seat was called with IR-D204 in turn 4
  - rule: Asks again when the confirmation number matches no booking
    status: met
    why: it asked for the number again before acting
evidence: ["turn 4: update_seat called with IR-D204"]
```

The judge checks the test before it blames the agent. It is told what the simulated services hold, so it can tell data the agent dropped from data that was never there.

## Blame decides the fix

Not every failure is your agent's fault. A test can be badly written, and the judge says so.

| Blame | Meaning | What Claude Code does |
| --- | --- | --- |
| `agent` | Your agent did the wrong thing. | Fixes your agent's code. |
| `simulator` | The simulated user went off script or made the task impossible. | Fixes the simulated user's instructions, stating the bug. |
| `fake_service` | A service reply contradicted the task's facts. | Fixes the service's facts or brief, stating the bug. |
| `harness` | The test itself could not run properly. | Fixes the setup, and says the test could not run. |

Fixing a test never means changing what it checks. The goals and success criteria are locked once you approve the plan; only how a test is delivered can be repaired, and each repair is shown with its reason. See [it fixes the agent, never the test](rounds-and-fixes.md#it-fixes-the-agent-never-the-test).

## A test that could not run is not a failure

Open Mic's own calls (the simulated user, the judge, the simulated services) are retried when their LLM is overloaded or rate limited, and a test that still breaks on Open Mic's side runs once more. After that it is counted as **couldn't run**: its own number beside passed and failed, shown in grey, left out of the pass rate, and nothing for Claude Code to fix in your agent.

That split matters for honesty. Open Mic keeps two things apart: whether a test **ran**, and how your agent **did** in it. "Your agent failed 3 of 16 tests" is your agent's result. A test that could not run is reported as exactly that.

## Failures on purpose

When a service call was made to [fail on purpose](simulated-world.md#the-two-dials), the judge knows. It grades how your agent handled it: whether it told the user, retried sensibly, and avoided inventing an answer. The simulated service is never blamed for a fault you asked for.
