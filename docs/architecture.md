# Architecture

Open Mic is a plugin for your own Claude Code, a window around it, and two computers on Runta.

![Your laptop, two computers on Runta, and a pull request on GitHub](architecture.svg)

## Why two computers

Your agent is the thing under test: it may do anything, including the wrong thing. So it runs alone, on a computer that can reach its LLM and nothing else, and that never holds a key.

Claude Code needs the opposite: it has to run commands freely for hours, read results, edit code and push a branch. So it gets its own computer. That one holds no keys either, and its access to your Runta account is limited to its own agent computer.

Neither computer can reach your laptop, and neither can reach the rest of your Runta account.

## What runs where

| Where | What runs there |
| --- | --- |
| **Your laptop** | Your Claude Code with the Open Mic plugin; the window and its Run view. The audit, the plan and the sign-in. |
| **Playground computer** | Claude Code (moved from your laptop, with the conversation); the runner, which plays the simulated users and the judge; the watch page's server. A copy of your repo, where the fixes are made. |
| **Agent computer** | Your agent, installed from your repo; the adapter; the harness that passes turns back and forth; the simulated service; the counting proxy. |

## The path of one test

1. The runner asks the harness to start a conversation for a task.
2. The simulated user writes the opening message. The harness hands it to the adapter, which hands it to your agent.
3. Your agent calls its LLM. The call goes to the **counting proxy** on the same computer, which counts the tokens and forwards it. On the way out, Runta swaps the placeholder for your real key.
4. Your agent calls an outside service. The address in its environment points at the **simulated service**, which answers.
5. Your agent replies. The reply goes back to the simulated user, who answers, and so on until the user is satisfied or gives up.
6. The judge reads the conversation, the tool steps and the service calls, and gives a verdict.

The simulated user's and the judge's own LLM calls also leave through the agent computer, so your key stays in Runta for them too.

## The window

`open-mic` opens one terminal window with two sides: Claude Code on the left, and on the right the Run view (and a Commands tab). It is a `tmux` session, which is why it survives a closed terminal, and why `open-mic` can come back to a run.

Once the run has moved to Runta, the left side is Claude Code on the playground computer, shown through your terminal. Closing the window does not stop it.

## The packages

Open Mic is one npm package built from six parts:

| Package | What it is |
| --- | --- |
| `core` | The contracts: the plan, the agent config, the adapter protocol, results. |
| `runta` | The Runta client, and the setup of the two computers. |
| `mcp` | The MCP server plugged into your Claude Code, and the guides it follows. |
| `harness` | What runs on the agent computer: the harness, the simulated service, the counting proxy. |
| `runner` | The `open-mic` command, the window, and the runner that plays the rounds. |
| `progress-page` | The watch page. |

## Rules that are enforced, not asked for

Claude Code does the reasoning: what to test, why a test failed, how to fix it. The plugin and the runner hold the lines that must not move:

- Nothing is spent before you confirm the plan.
- No key is accepted in chat.
- The budget is a hard stop, enforced on the agent computer's network.
- Fixes go to a branch of their own, one commit per round, and a commit holds only your agent's code.
