# The plan form

Before anything is spent, Claude Code stops and asks you to confirm the plan. The Run view's **Plan** tab turns into a form, and every part of it says what it does.

![The Run view's Plan tab: goals, tasks with their simulated users, and the users](img:tui-plan.png)

## What you can change

| Part | What it does | In the plan file |
| --- | --- | --- |
| **Tasks** | Tick a task off and it stays in the plan but is left out of the rounds. At least one stays on. | `skip` |
| **Simulated users** | The same, for each user. A user whose task is tied to them cannot be switched off while that task is on. | `skip` |
| **Shuffled tests a round** | How many extra tests pair a task with a user other than its own. | `fresh_per_round` |
| **Replies that change** | How many of the outside services' recorded replies are written anew each round. Only shown when your agent calls outside services. | `fake_service.variation` |
| **Calls that fail** | How many calls to outside services fail on purpose, and in which ways. | `fake_service.faults` |
| **May refuse** | Per service: whether its calls may also come back 401 or 403. | `fake_service.faults.refused` |
| **Optimize token economics** | Under "After the fixes", on by default: a last round that makes a conversation cost less and shows the cost before and after. A change stays only if the tests still pass. | `optimize_tokens` |
| **Also measure Runta's token saving** | Off by default: measures, in that same round, what Runta's own token saving would do for your agent. | `token_saving_check` |

## Keys and mouse

| Key | Does |
| --- | --- |
| `↑` `↓` | Move between rows. |
| `space` | Tick or untick the row. |
| `←` `→` | Turn a dial down or up. |
| `enter` | Press the button you are on. |

Everything is also clickable: rows, the dials' tracks, the buttons.

## Confirm, or send it back

- **Confirm and start** answers Claude Code, which carries on.
- **Ask Claude Code to change it** sends it back to talk, for anything the form cannot do: a new task, a different goal, a bigger budget.

Each change is written to the plan file at once, in place, so the file in your folder always matches what you see.

## Confirming locks what the tests check

Your confirm is the approval the whole run is held to. From then on the goals, the success criteria, the pass target, which tasks and users are in, and the dials are locked: a round refuses to start if any of them differs from what you approved, and there is no way to approve such a change from inside a run.

So this form is the moment to get the plan right. After you confirm, the Plan tab shows what you approved under "Between rounds". See [it fixes the agent, never the test](docs:rounds-and-fixes#it-fixes-the-agent-never-the-test).
