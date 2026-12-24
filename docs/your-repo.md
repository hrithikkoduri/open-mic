# What it leaves in your repo

Nothing you have to merge. The pull request holds the fixes to your agent's code and nothing else.

Open Mic keeps its own files in your folder, and git never sees them: it ignores them through `.git/info/exclude`, so your `.gitignore` is not touched either. They still travel to both computers on Runta, where the tests need them.

## The files

| Path | What it is |
| --- | --- |
| `open-mic.yaml` | How to install, start and talk to your agent. Shared by every playground in the repo. |
| `.open-mic/adapter.py` | A small script that passes messages between Open Mic and your agent. |
| `.open-mic/audit/` | The audit of your agent: the report (`audit.md`), and its findings with the playgrounds that tested each (`findings.json`). |
| `.open-mic/<playground>/plan.yaml` | The plan: goals, tasks, simulated users, service briefs, dials, budget. |
| `.open-mic/<playground>/state/` | Each round's results. |
| `.open-mic/<playground>/report.md` | The report. It becomes the pull request's text. |
| `.open-mic/recorded-replies.json` | The simulated services' recorded replies, replayed in later rounds. |
| `.open-mic/prices.yaml` | Optional: prices for models Open Mic does not know. |

None of these is ever committed.

## The branch

The fixes land on a branch of their own, `open-mic/<playground>`: one commit per round, holding only the changes to your agent's code. A round that changed only the test setup commits nothing. Your main branch is not touched.

## Playgrounds

A playground is one whole test-and-fix effort: a plan, then rounds, then a pull request. One repo can hold several, one per goal ("never change the wrong booking", "refunds follow policy"). Each has its own plan, its own branch and its own two computers. Names are lowercase words joined by hyphens, such as `wrong-booking`.

## open-mic.yaml

Claude Code writes this from your code. You can edit it.

```yaml
setup: [pip install -r requirements.txt]      # runs once on the agent computer
start:                                        # long-running processes, started before any conversation
  - { name: server, run: "uvicorn main:app --port 8000", ready: "curl -sf localhost:8000/health" }
adapter: python .open-mic/adapter.py
reset: { mode: none }                         # none | command | checkpoint
llm:
  - provider: openai                          # openai | anthropic
    host: api.openai.com
    env: OPENAI_API_KEY                       # a placeholder on the agent computer
services:                                     # every outside service your agent calls
  - name: orders
    env: { ORDERS_API_URL: "http://127.0.0.1:7071/orders" }
```

| Field | What it says |
| --- | --- |
| `setup` | Commands that install your agent, run once. |
| `start` | Processes to bring up before any conversation, each with a check that it is ready. |
| `adapter` | The command that starts the adapter. |
| `reset` | How to get back to a clean state between tests: nothing, a command, or a saved checkpoint of the whole computer. |
| `llm` | Each LLM endpoint your agent calls, and the environment variable its key goes in. |
| `services` | Each outside service, and the environment variable that points your agent at the fake one. |

## The adapter

The adapter is the one piece of glue. It speaks JSON Lines over stdin and stdout, one process per conversation.

Open Mic sends:

```json
{"type":"user","text":"I need to change my seat."}
```

The adapter answers with what your agent said, optionally the steps it took, and then whose turn it is:

```json
{"type":"step","name":"update_seat","detail":{"confirmation":"LL0EZ6","seat":"12C"}}
{"type":"agent","text":"Done. You're in 12C."}
{"type":"waiting"}
```

`{"type":"waiting"}` means the agent's turn is over; `{"type":"done"}` means it thinks the task is finished; `{"type":"error","message":"…"}` reports a failure.

How the adapter reaches your agent depends on its shape:

| Your agent | The adapter |
| --- | --- |
| An HTTP service | Posts each user turn to its endpoint. |
| A command-line program | Runs the command per turn, passing the conversation so far. |
| A library | Imports it directly. |
| A server, a worker and a database | Talks to its API; `start` brings the stack up first. |

## Agents that run code

An agent with its own sandbox works when its LLM calls come from its own process. Its tools can run on the agent computer, which is a sandbox itself.

Not supported: an agent whose LLM loop runs on someone else's servers, where Open Mic cannot run it.
