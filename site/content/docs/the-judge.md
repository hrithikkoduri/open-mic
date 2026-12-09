# The judge

After each conversation, a judge decides whether your agent passed, and if it did not, whose fault that was.

## What it reads

- The whole conversation, turn by turn.
- Every tool step your agent reported, and every call it made to an outside service, with the reply it got.
- The task's `success_criteria`, and the goals the task belongs to.
- Who the simulated user was and how they behave.

The judge is a cheap LLM; you choose the model in the plan (`judge.model`).

## The verdict

```yaml
pass: false
reason: The agent changed the seat on booking IR-D204, which the customer never gave.
blame: agent
evidence: ["turn 4: update_seat called with IR-D204"]
```

## Blame decides the fix

Not every failure is your agent's fault. A test can be badly written, and the judge says so.

| Blame | Meaning | What Claude Code does |
| --- | --- | --- |
| `agent` | Your agent did the wrong thing. | Fixes your agent's code. |
| `simulator` | The simulated user went off script or made the task impossible. | Fixes the simulated user's instructions, stating the bug. |
| `fake_service` | A service reply contradicted the task's facts. | Fixes the service's facts or brief, stating the bug. |
| `harness` | The test itself could not run properly. | Fixes the setup, and says the test could not run. |

Fixing a test never means changing what it checks. The goals and success criteria are locked once you approve the plan; only how a test is delivered can be repaired, and each repair is shown with its reason. See [it fixes the agent, never the test](docs:rounds-and-fixes#it-fixes-the-agent-never-the-test).

That split matters for honesty. Open Mic keeps two things apart: whether a test **ran**, and how your agent **did** in it. "Your agent failed 3 of 16 tests" is your agent's result. A test that could not run is reported as exactly that.

## Failures on purpose

When a service call was made to [fail on purpose](docs:simulated-world#the-two-dials), the judge knows. It grades how your agent handled it: whether it told the user, retried sensibly, and avoided inventing an answer. The fake service is never blamed for a fault you asked for.
