---
name: open-mic
description: Test, debug and fix an AI agent with Open Mic (the open-mic MCP on Runta). When the user says "Start Open Mic" (the open-mic window's first message) or asks how to start, call the welcome tool first. Use whenever the user says "open mic" (for example "test my agent with open mic: it must never change the wrong booking"); start with the start_playground tool. When they ask to audit their agent ("audit my agent with open mic"), call scan_repo: no Runta account needed. Also use when writing open-mic.yaml, an adapter, or a playground plan (.open-mic/<playground>/plan.yaml); when setup_agent_computer, try_pair or run_pair fails; when reading a pair's verdict to decide what to fix; or when running test-and-fix rounds.
---

# Open Mic

The user's agent runs on its own locked-down Runta computer (the **agent computer**). A **simulated user** (a
cheap LLM playing a persona) talks to it through an **adapter**; a **judge** grades each conversation. You read the
agent, write the config, adapter and plan, run pairs, read what failed, fix it, and run again. When the user says
"open mic", call `start_playground` with a short name for the goal (like `wrong-booking`) and follow the guide
it returns. A repo can have several playgrounds, one per goal; pass `playground` to the tools when it has more than
one. This skill covers what tends to go wrong.

**If the tools aren't there** (no `scan_repo` or `start_playground` in this session), Open Mic isn't set up in
this Claude Code, or this session started before it was. Tell the user exactly this: run `open-mic setup` in a terminal
(it says whether Claude Code has Open Mic), then start a new Claude Code session. Don't suggest adding a
connector: Open Mic runs on their computer, not as a claude.ai connector.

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
| `{ ok: false, stage: "setup", failed_step, error }` | A setup step failed; `error` has the command's output | Fix open-mic.yaml (wrong path, missing dependency) or the agent; rerun setup |
| `failed_step: "start: <name>"` with `not ready after 120 s` and log lines | The agent's own service never passed its ready check | Read the log lines: wrong command, wrong port, missing env var, crash on boot |
| `before_pair: [{ what: "restarted", service, detail }]` | A service had crashed and was restarted for you; `detail` has its log from before | Treat it as a real bug in the agent unless the log says otherwise |
| `process_log` with a traceback, and `step error: …` in the transcript | The agent crashed inside its own code during the conversation | Fix the agent's code. The traceback names the file and line |
| `ended: "error"`, no traceback | The adapter itself failed (bad JSON line, never sent `waiting`) | Fix the adapter; prove it with try_pair |
| Service call `answered_by: "no_brief"`, status 501 | The agent called an outside service with no brief in the plan | Add a brief (and per-task facts) to the plan |
| Verdict `blame: "agent"` | The agent's behaviour failed the task | Fix the agent's code or prompts |
| Verdict `blame: "simulator"` or `"fake_service"` | The test, not the agent, went wrong | Fix the persona, the task or the brief in the plan; don't touch the agent |
| `runta_cross_check: { calls: 0, note }` | Runta didn't record usage on that computer's gateway | Nothing; our own count is the one that matters |

## Token economics: after the fixes, make a conversation cost less

When the token round is due, `token_findings` gives you measurements of what the agent really sent. They are not
instructions and there is no checklist. The goal is one thing: a conversation with this agent costs less, and the
agent says and does what it did. How you get there is your judgement; the user has logged off and expects you to use
it. Don't ask them.

Look at the whole picture before you change anything. Read the numbers next to the agent's code and work out where
the money goes: what is sent on every call, how much of it comes from cache, how many calls a conversation takes, how
long the instructions and the tool descriptions are, what a tool sends back and how long it stays in the conversation.
The biggest number is not always the best place to cut; the best change is the one that saves the most for the least
risk to what the agent does.

Things worth knowing while you think:

- A provider can only reuse the start of a prompt that is identical to last time. What never changes belongs first;
  what changes (the time, this user's data, the newest turn) belongs last. One changing line near the top makes
  everything after it full price.
- Anthropic caches only what is marked for it; OpenAI-style providers cache a long steady start by themselves.
  Reading from cache costs about a tenth, so what is cached matters less than what is not.
- Words the model reads on every call are paid for on every call: instructions that say a thing twice, examples that
  teach nothing, a long description of a tool that a sentence would cover, a tool result with fields nobody reads.
- A result the agent fetched stays in the conversation for every later call. Smaller results, or fewer calls, save more
  than they look.
- Shorter is not the aim. An instruction that stops a failure the tests found is worth its tokens.

Keep your hand light. Prefer changes that move or mark text over changes that remove it, and a tighter sentence over
a missing rule. The tests reach only part of what the agent does, so think about what a change could break that they
would never show: a tool no test happens to use is still a tool the agent's real users may need.

The token round is the judge. It runs the core tests again on your changes; if the agent passes fewer than before,
`round_status` tells you to undo them. In the report, say what you changed and why, what you left alone and why, and
the cost of a conversation before and after.

## Writing the plan (.open-mic/<playground>/plan.yaml)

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

## Writing open-mic.yaml

- `start:` every long-running process, in order, each with a `ready` command that exits 0 only when it truly serves
  (e.g. `curl -sf http://127.0.0.1:8000/health`). A docker compose stack works: `docker compose up` with a ready check
  on the app.
- Listen and connect on `127.0.0.1`, not `::1`: Runta computers have no IPv6.
- `llm:` one entry per LLM endpoint the agent calls: `name`, `kind` (openai | anthropic | openai-compatible), `base_url`
  (required for openai-compatible), `key_env` (the env var it reads the key from: "stub" inside the agent computer),
  `models` (exact ids). Plain settings such as a base URL or model variable go in `env:`. If the code doesn't say which
  endpoint and model the agent really uses, ask the user ("Parasail, DeepSeek v4.1") and fill in the exact base URL and
  model id. Never put a real key anywhere: the user runs `open-mic keys` in the repo, in their own terminal, which checks
  each key and model; never in chat.
- `services:` every outside service, pointing its base-URL env var at `http://127.0.0.1:7071/<name>`. If the agent hard-codes a service's address instead of reading it from a setting, change that one line to read an env var that falls back to the real address (nothing changes for the user outside the playground), and say so in the PR.
- `reset:` `none` if conversations share no state; `command` to clear a database between pairs; `checkpoint` to
  restore a snapshot of the whole agent computer (16 s per pair). Prefer `command` when it can clear the state:
  `checkpoint` makes a new computer before each pair, so the playground computer's Runta token reaches all the user's
  computers. Say so to the user before choosing it.
- If check_plan warns that dependencies aren't pinned, tell the user: the agent computer installs the newest
  versions, which can break an agent that works on their machine.

## Writing the adapter (.open-mic/adapter.<ext>)

- JSON Lines: read `{"type":"user","text"}`; write `{"type":"agent","text"}`, `{"type":"step","name","detail"}`,
  then exactly one of `{"type":"waiting"}`, `{"type":"done"}`, `{"type":"error","message"}` per turn.
- Drive the agent the way its own UI or server does, so you test the real path (its HTTP endpoint, with its own
  conversation state). Calling internals directly can hide real bugs: the airline agent's server crashed on every
  handoff, and only an adapter going through the server found it.
- Emit a `step` for every tool call and result you can see: the judge grades actions from them.
- Never let the adapter die mid-turn: catch errors and write `{"type":"error","message"}` with the real cause.
- Don't change the agent to make the adapter easier.
