# Roadmap

What Open Mic does today, and what comes next. [SPEC.md](SPEC.md) has the detail behind each line.

## Works today

| Area | What is there |
| --- | --- |
| Audit | Reads the agent's repo for secrets in code, the outside hosts it calls and token waste. No account needed. |
| Plan | Goals, tasks and named simulated users written from the code and the user's words; a form in the panel to tick, untick and tune them; nothing runs before the user confirms. |
| Agent computer | The agent installed from the repo on a locked-down Runta computer. Its LLM key is a Runta secret added on the way out; the agent only ever sees a placeholder. |
| Fake services | Outside calls answered from pinned, recorded or written replies. Dials for variation and for faults (down, slow, error, malformed, rate limited, 401 and 403 per service). |
| Simulated users | Named people with a manner, tied to a task; every reply is continue, satisfied or unsatisfied. Shuffled pairs each round. |
| Judge | Grades each conversation against the goals and says whether the agent or the test is to blame. |
| Rounds | Run on the playground computer by the user's own Claude Code: test, fix, one commit, again, until the target or the budget. |
| Our own token counting | A counting proxy on the agent computer prices every LLM call, so the budget does not depend on anyone else's numbers. |
| Token-saving check | The last round's requests sent again with Runta's token saving off and on, and the core tests run once with it on. |
| Watch page | The run in a browser, live and as a replay: Claude Code's work, the conversation, the tests, each commit's diff. |
| The window | Claude Code beside a live panel (Audit, Plan, Rounds, Map), keyboard and mouse. |
| Leaving and coming back | `open-mic logoff` leaves the run going; `open-mic` returns to it; `open-mic shutdown` removes every computer, secret and sign-in. |
| Pull request | A branch with one commit per round, the agent's fixes only, and a pull request with the report as its text when `gh` is signed in. |
| Install | `npm install -g open-mic`, then `open-mic setup` adds the plugin to Claude Code. |

## Next

- **A prebuilt computer image**, so setup does not install Node, Claude Code and the agent's dependencies every time.
- **Prices for more models.** A model missing from the price table has to be priced by hand in the plan today.
- **The plan form outside the confirm step**, so dials can be changed between rounds from the panel.
- **The watch page on a phone**: it is laid out for a desktop; small screens get tabs but need a pass.
- **A docs site** at open-mic.dev.
