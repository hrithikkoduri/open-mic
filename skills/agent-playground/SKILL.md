---
name: agent-playground
description: Test, debug and fix an AI agent with Agent Playground (the agent-playground MCP on Runta). When the user says "Start Agent Playground" (the apl window's first message) or asks how to start, call the welcome tool first. Use whenever the user says "agent playground" (for example "test my agent in agent playground: it must never change the wrong booking"); start with the start_playground tool. When they ask to audit their agent ("audit my agent in agent playground"), call scan_repo: no Runta account needed. Also use when writing agent-playground.yaml, an adapter, or a playground plan (.agent-playground/<playground>/plan.yaml); when setup_agent_computer, try_pair or run_pair fails; when reading a pair's verdict to decide what to fix; or when running test-and-fix rounds.
---

# Agent Playground

The user's agent runs on its own locked-down Runta computer (the **agent computer**). A **simulated user** (a
cheap LLM playing a persona) talks to it through an **adapter**; a **judge** grades each conversation. You read the
agent, write the config, adapter and plan, run pairs, read what failed, fix it, and run again. When the user says
"agent playground", call `start_playground` with a short name for the goal (like `wrong-booking`) and follow the guide
it returns. A repo can have several playgrounds, one per goal; pass `playground` to the tools when it has more than
one. This skill covers what tends to go wrong.

**If the tools aren't there** (no `scan_repo` or `start_playground` in this session), Agent Playground isn't set up in
this Claude Code, or this session started before it was. Tell the user exactly this: run `apl setup` in a terminal
(it says whether Claude Code has Agent Playground), then start a new Claude Code session. Don't suggest adding a
connector: Agent Playground runs on their computer, not as a claude.ai connector.

## Stay inside the repo

Read the repo's files and its own environment (its .venv, node_modules, lock files; `pip show` or `npm ls` run in the
repo). Never search the whole disk or the home folder (`find /`, `find ~`): macOS then asks the user for access to
Documents, Photos, Music and network drives, and it takes minutes. If a package's source isn't in the repo's
environment, go by its documentation or ask the user.

## The loop: every failure comes back to you, so fix and rerun

On the laptop: the audit and the plan only. When the user says start: `check_key`, then `setup_playground_computer`;
the work moves to the playground computer, where these run (they refuse on the laptop):

1. `check_plan` until it reports no problems. Read its warnings too.
2. `setup_agent_computer`. It is safe to run again after any fix.
3. `try_pair` with two or three scripted lines: proves the adapter before any simulated user spends money.
4. `run_pair` on one core pair, then more.
5. On any failure, read the whole result, fix the cause, and go back to 2 (or 1 if you changed the plan).

What failures look like, and what to do:

| You see | It means | Do |
|---|---|---|
| `{ ok: false, stage: "setup", failed_step, error }` | A setup step failed; `error` has the command's output | Fix agent-playground.yaml (wrong path, missing dependency) or the agent; rerun setup |
| `failed_step: "start: <name>"` with `not ready after 120 s` and log lines | The agent's own service never passed its ready check | Read the log lines: wrong command, wrong port, missing env var, crash on boot |
| `before_pair: [{ what: "restarted", service, detail }]` | A service had crashed and was restarted for you; `detail` has its log from before | Treat it as a real bug in the agent unless the log says otherwise |
| `process_log` with a traceback, and `step error: …` in the transcript | The agent crashed inside its own code during the conversation | Fix the agent's code. The traceback names the file and line |
| `ended: "error"`, no traceback | The adapter itself failed (bad JSON line, never sent `waiting`) | Fix the adapter; prove it with try_pair |
| Service call `answered_by: "no_brief"`, status 501 | The agent called an outside service with no brief in the plan | Add a brief (and per-task facts) to the plan |
| Verdict `blame: "agent"` | The agent's behaviour failed the task | Fix the agent's code or prompts |
| Verdict `blame: "simulator"` or `"fake_service"` | The test, not the agent, went wrong | Fix the persona, the task or the brief in the plan; don't touch the agent |
| `runta_cross_check: { calls: 0, note }` | Runta didn't record usage on that computer's gateway | Nothing; our own count is the one that matters |

## Writing the plan (.agent-playground/<playground>/plan.yaml)

- **Exact fields only.** Unknown fields are errors. Task: `id, title, goal_ids, opening, hidden_details,
  success_criteria, service_facts, prepare, max_turns, timeout_s, user, user_fixed`.
- **`opening` is third person and has no name**: what the user wants ("On today's SFO to LA flight FLT-123, wants seat
  12C instead of 23A"). The simulated user words it.
- **Ground every task in the agent's real data.** Read where its data lives (demo data in code, an outside service,
  its own database). Name only bookings, orders or users that exist there, or create them with `prepare` (SQL, the
  app's API) or the fake service's `service_facts`. Never ask for something already true: if 23A is already the
  seat, ask for a different one.
- **`hidden_details`** are what the user knows but gives only when asked. That is how you test whether the agent asks.
- **Success criteria must be checkable from the transcript and the tool steps** (e.g. "update_seat is called with
  confirmation LL0EZ6 and seat 12C"), not from the agent's internal state.
- **Personas (3–5) are the simulated users, each a different person**: `name` is their own name ("Priya Shah"),
  `behaviour` a short label ("Curt and impatient"). They differ in clarity, expertise, patience, tone and language
  ("hi+en", "es"), with one or two concrete behaviours each ("gives the confirmation number with one wrong letter
  first"). Every task names its `user`. Where the agent's data names the customer, that person is one of the users
  and their tasks get `user_fixed: true`.
- **The user confirms the plan in the panel's plan form** (`confirm_plan`): tasks and users on or off, shuffled tests
  a round, and for outside services how much data changes and how often calls fail. Don't ask "start?" in chat.
- Agents are not deterministic. One pass or fail proves little; core pairs repeat every round for that reason.

## Writing agent-playground.yaml

- `start:` every long-running process, in order, each with a `ready` command that exits 0 only when it truly serves
  (e.g. `curl -sf http://127.0.0.1:8000/health`). A docker compose stack works: `docker compose up` with a ready check
  on the app.
- Listen and connect on `127.0.0.1`, not `::1`: Runta computers have no IPv6.
- `llm:` one entry per LLM endpoint the agent calls: `name`, `kind` (openai | anthropic | openai-compatible), `base_url`
  (required for openai-compatible), `key_env` (the env var it reads the key from: "stub" inside the agent computer),
  `models` (exact ids). Plain settings such as a base URL or model variable go in `env:`. If the code doesn't say which
  endpoint and model the agent really uses, ask the user ("Parasail, DeepSeek v4.1") and fill in the exact base URL and
  model id. Never put a real key anywhere: the user runs `apl keys` in the repo, in their own terminal, which checks
  each key and model; never in chat.
- `services:` every outside service, pointing its base-URL env var at `http://127.0.0.1:7071/<name>`. If the agent hard-codes a service's address instead of reading it from a setting, change that one line to read an env var that falls back to the real address (nothing changes for the user outside the playground), and say so in the PR.
- `reset:` `none` if conversations share no state; `command` to clear a database between pairs; `checkpoint` to
  restore a snapshot of the whole agent computer (16 s per pair).
- If check_plan warns that dependencies aren't pinned, tell the user: the agent computer installs the newest
  versions, which can break an agent that works on their machine.

## Writing the adapter (.agent-playground/adapter.<ext>)

- JSON Lines: read `{"type":"user","text"}`; write `{"type":"agent","text"}`, `{"type":"step","name","detail"}`,
  then exactly one of `{"type":"waiting"}`, `{"type":"done"}`, `{"type":"error","message"}` per turn.
- Drive the agent the way its own UI or server does, so you test the real path (its HTTP endpoint, with its own
  conversation state). Calling internals directly can hide real bugs: the airline agent's server crashed on every
  handoff, and only an adapter going through the server found it.
- Emit a `step` for every tool call and result you can see: the judge grades actions from them.
- Never let the adapter die mid-turn: catch errors and write `{"type":"error","message"}` with the real cause.
- Don't change the agent to make the adapter easier.
