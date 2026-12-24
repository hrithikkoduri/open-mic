# Open Mic — spec

Test your AI agent against simulated users, fix what fails, and get a PR.
It runs on Runta, and your own Claude Code does the thinking.

Open Mic is its own product. It works with any Runta account on its
own; Fennec is an optional way in (§3.2).

Status: draft, 2026-12-07. M0 results are in §11.

---

## Glossary

Every other section uses these words and only these.

| Term | Meaning |
|---|---|
| **Agent** | The user's AI agent being tested, in the user's own repo |
| **Primary computer** | Where the user's Claude Code, our MCP, the runner and the progress page run. The laptop while planning; a Runta computer once the playground moves to the cloud |
| **Playground computer** | The primary computer we create on Runta for the user (the default) |
| **Agent computer** | A separate, locked-down Runta computer where the agent runs during tests |
| **Playground** | One whole test-and-fix effort on one agent: a plan, then rounds, then a PR |
| **Round** | One pass over a set of pairs, followed by fixes and one commit |
| **Task** | Something a user wants from the agent, such as "change my seat" |
| **Persona** | A kind of simulated user: how clear, patient, expert they are, their tone and language |
| **Pair** | One task done by one persona, such as "change my seat" × "angry customer" |
| **Core pair** | A pair that runs in every round, so scores compare across rounds |
| **Fresh pair** | A pair that runs in one round only, so fixes can't just target the core pairs |
| **Simulated user** | A cheap LLM playing a persona in a pair |
| **Judge** | A cheap LLM that grades each pair: pass or fail, why, and who is to blame |
| **Outside service** | Anything the agent calls besides its LLM: an orders API, a calendar, a database |
| **Fake service** | A server on the agent computer that answers the agent's calls to outside services |
| **Service brief** | Claude Code's description of one outside service: what it does and its reply format. The fake service answers from it |
| **Recorded reply** | A fake-service reply saved the first time and replayed in later rounds |
| **Adapter** | A small script in the user's repo that passes messages between our harness and the agent |
| **Harness** | Our program on the agent computer that starts the adapter and passes turns back and forth |
| **Runner** | Our program on the primary computer that runs rounds: simulated user, harness calls, judge, tokens |
| **Progress page** | A web page showing a playground's rounds, scores, tokens, cost and transcripts |

## 1. Who it is for and the trigger

**User:** a developer who builds an agent of their own (a support bot, a
research agent, an internal ops agent) with a common SDK: OpenAI Agents SDK,
Vercel AI SDK, LangGraph, or plain API calls. They already use Claude Code.

**Trigger:** they changed the agent (a new prompt, a new tool, a cheaper model)
and they don't know what broke. Testing it means typing at it by hand, against
real services, with real keys, while watching the bill. Clean test prompts
pass. The failures come from real people: vague asks, changed minds, pushback,
and questions the agent forgets to ask.

**What they want to say:** "Test my agent with open mic: make sure it books meetings without stopping to
ask twice, and cut its token use", and come back to a PR. The words "open mic" are the cue: the skill and
the MCP instructions both tell Claude Code to call `start_playground` when it hears them. No slash command.

## 2. The journey

| Step | Where | What the user does | What they see |
|---|---|---|---|
| 1. Audit (no signup) | Their Claude Code, laptop | `claude mcp add open-mic …`, then "audit my agent" | `audit.md`: outside services the agent calls, secrets it reads, tools it exposes, model and rough cost per task, risks |
| 2. Goals → plan | Same chat | States goals in plain words | Claude Code names a playground for the goal and drafts `.open-mic/<name>/plan.yaml`: 15–30 tasks, 3–6 personas, success criteria, service briefs, and an adapter. The user reads it once and approves |
| 3. Agent computer up | Same chat + their terminal | Signs up to Runta; runs `open-mic login`, then `open-mic keys` in the repo, in their own terminal (keys never go into chat); sets a budget | The agent computer boots with their repo; `try_pair` shows a first conversation |
| 4. Go to the cloud | Same chat + terminal | Says "move this to the cloud". Then runs `open-mic connect` and closes the laptop | The playground computer is created with the repo, our MCP and this conversation. `open-mic connect` opens Claude Code there, on the same conversation |
| 5. Rounds | Runta | Opens the progress page link whenever they like | Task × persona grid filling in, scores per round, tokens per task, budget used, every transcript |
| 6. PR | GitHub | Reviews the PR | One commit per round, a final report, and the plan committed as a reusable test suite |

## 3. Architecture

```
 ┌──────────────── primary computer (laptop while planning → playground computer on Runta) ───────────────┐
 │  Claude Code (the user's own login and conversation)                                                   │
 │     │  reasons: writes plan, service briefs, adapter; reads failures; fixes code; opens the PR         │
 │     ▼                                                                                                  │
 │  open-mic MCP  ── enforces: schema, seeded pairs, budget, one commit per round                 │
 │     │                                                                                                  │
 │  runner (long-running)  ── simulated user + judge (cheap LLM), writes state.json                       │
 │     │                                                                                                  │
 │  progress page (public port with a secret token in the link)                                           │
 └─────┼──────────────────────────────────────────────────────────────────────────────────────────────────┘
       │ Runta API: create, exec, files, egress, secrets, events
       ▼
 ┌──────────────── agent computer (Runta, locked down) ───────────────────────────────────────────────────┐
 │  harness ── starts the user's adapter per conversation, passes turns (JSON lines)                      │
 │  fake service 127.0.0.1:7071 ── answers outside-service calls: recorded reply, else LLM from the brief │
 │  the agent (their repo, their code)                                                                    │
 │  network out: LLM provider hosts only · key in the VM = "stub", swapped in at Runta's gateway          │
 │  Runta counts every LLM call made here → tokens per pair                                               │
 └────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

**Split of work.** Claude Code reasons; our code enforces rules. Claude Code
writes everything that needs judgment: tasks, personas, service briefs, the
adapter, the fixes, commit messages and the report text. The MCP and runner
only validate, seed, run, count, cut off spending, and commit when told.

### 3.1 The two computers

| Setting | Primary computer (playground computer) | Agent computer |
|---|---|---|
| Created by | `move_to_cloud` | `setup_agent_computer` |
| Image | `clean` (Ubuntu 24.04, Docker preinstalled) | `clean` |
| Network out | Open (Claude Code needs Anthropic, GitHub, npm) | Allowlist: the agent's LLM hosts only |
| Secret swap | None. Claude Code signs in itself | One rule per LLM host: the VM sends "stub", Runta's gateway puts in the real key |
| Env vars | — | `<KEY>=stub`, fake-service URLs, `OPEN_MIC_TASK_ID` |
| Token saving (JSON arrays, logs, search results, git diffs) | Off | Off: it would change what the agent sends |
| Tool I/O capture, session content capture | Off | Off |
| Idle sleep | Off while a playground runs | Off during a round, on between rounds (5 min). A sleeping computer freezes a running test (M0 #6) |
| Auto shutdown / delete | Off; `shutdown_computers` deletes it | Off; `shutdown_computers` deletes it |
| Public port | One, for the progress page | None; reached through Runta `exec` |
| Size | 2 vCPU, 4 GB | 2 vCPU, 4 GB; changeable in `open-mic.yaml` |

### 3.2 Hosts: who provides the primary computer

The code that needs a primary computer asks a small **host** interface for
two things: a Runta runtime id, and a way for the user to connect to it.

| Host | Primary computer | How the conversation moves | Claude sign-in |
|---|---|---|---|
| `own` (default) | The playground computer, created by `move_to_cloud` | We upload the conversation file and the repo working copy; `open-mic connect` opens a terminal there running `claude --resume <id>` | Once, on first `open-mic connect` |
| `fennec` (optional) | Fennec's existing computer (its runtime id from `fen runtime status`) | Fennec's own `claude --continue` (or `fen attach <session>` until our upstream fix lands) | Already done by Fennec |

Both hosts get our MCP installed (`claude mcp add -s user`, M0 #2) and a
working copy of the repo, because Fennec's file access goes back to the Mac
and stops when the lid closes (M0 #1). The agent computer and everything else
are the same code for both. Changes to Fennec's computer (such as a public
port) need the user's yes.

## 4. Decisions (with reasons)

1. **Two computers, not one.** On one machine:
   - The agent under test would get Claude Code's GitHub and LLM access, because Runta's network rules and key swaps apply to the whole computer.
   - Its token count would mix with Claude Code's, because Runta counts per computer.
   - The budget cut-off would also cut Claude Code.

   One computer per pair is cut: it buys parallelism v1 doesn't need, and costs a boot per pair.
2. **Fake services answer with an LLM, then replay.** Claude Code writes a service brief per outside service; the fake service asks a cheap LLM for a reply that fits the brief and the task.
   - The first reply to a given request in a given task is recorded. Later rounds replay it, so core pairs stay comparable.
   - A brief can also pin exact replies for requests that must never vary.
   - The fake service's own LLM calls run on the agent computer, so Runta counts them; they are told apart from the agent's by `provider_request_id` and reported as their own line.
   - A call to a service with no brief gets a 501 and is logged. Claude Code adds a brief before the next round.
3. **Random but seeded.** Core pairs repeat every round; fresh pairs are new each round. The score is the core pass rate; the fresh pass rate is shown next to it.
4. **Pairs run one at a time in v1.** Runta reports tokens per computer, so per-pair numbers come from non-overlapping time windows (exact by `provider_request_id` when the adapter reports it).
5. **The judge gives every failure a blame:** `agent`, `simulator` (the persona broke character or misled), `fake_service` (a wrong or missing reply) or `harness`. Only `agent` failures are fixed in the agent's code. The others are fixed in the plan.
6. **One commit per round, through a tool.** `commit_round` refuses a second commit for the same round, so the PR history reads as rounds.
7. **The simulated user and the judge use a cheap model on the user's own key.** It counts against the same budget. Their tokens come from the API responses, apart from the agent's.
8. **The user's agent stays theirs.** The playground adds an adapter file and an `open-mic.yaml`, both written by Claude Code and committed in the PR.
9. **Open Mic is standalone.** Fennec is a host option (§3.2), not a requirement.

## 5. Components

### 5.1 MCP server (`packages/mcp`)

Installed with the `open-mic` package (`npm install -g open-mic`; the command is `open-mic`), then
`open-mic setup`, which installs the package as a Claude Code plugin: the package folder is the plugin (`.claude-plugin/`,
`.mcp.json` running `node ${CLAUDE_PLUGIN_ROOT}/dist/open-mic-mcp.mjs`, and `skills/`) and a one-plugin marketplace. Claude
Code records it in `~/.claude/settings.json`; the terminal and the desktop app both load it. Setup then checks Claude
Code has it (the plugin is enabled, and the server started as the plugin starts it lists its tools) and says what is
wrong if not; `open-mic status` runs the same check. The playground computer runs the same `open-mic setup`.
It ships an `instructions` text that sends Claude Code to `start_playground` when the user says "open mic";
that tool names the playground and returns the guide for the journey (`packages/mcp/src/planning-guide.ts`).

| Tool | Needs Runta | What it does |
|---|---|---|
| `scan_repo` | no | Facts for the audit: LLM SDKs and models, env vars read, hosts named in the code, declared tools, entry points |
| `check_plan` | no | Validates `plan.yaml` and `open-mic.yaml`. Lists the core pairs for the seed, and services with no brief |
| `setup_agent_computer` | yes | Creates or reuses the agent computer, uploads the repo, runs setup, starts processes, locks the network, sets stub env and key swaps, starts the harness and fake service. Safe to run twice |
| `check_key` | yes | Says which LLM endpoints need keys (the agent's own; one more only when the plan names models for the testing side) and whether each is stored. Keys are set with `open-mic keys` in the user's terminal, never through chat |
| `try_pair` | yes | Runs one conversation now (scripted lines, or the simulated user from M4) and returns the transcript, fake-service calls and tokens |
| `move_to_cloud` | yes | Creates the playground computer (or uses Fennec's), installs Claude Code and our MCP, uploads the repo working copy and the conversation, stores the Runta token as a Runta secret swapped in for `api.runta.com` (never inside), and starts the runner and progress page there |
| `start_round` | yes | Starts round N (core plus fresh pairs) in the runner and returns at once |
| `round_status` | yes | Waits up to N seconds, then returns progress or the round summary |
| `get_result` | yes | Returns one pair's transcript, verdict, tokens and fake-service calls |
| `commit_round` | no | Commits staged changes as round N (one per round) and syncs the repo to the agent computer |
| `write_report` | no | Writes the final report data. Claude Code writes the prose |
| `shutdown_computers` | yes | Deletes the agent computer (and the playground computer when asked) |

Claude Code opens the PR itself with `gh` and the user's own git credentials.

**LLM endpoints.** `open-mic.yaml`'s `llm` lists each endpoint the agent calls: `name`, `kind` (`openai`,
`anthropic` or `openai-compatible`, which covers OpenRouter, Parasail, vLLM and the like), `base_url`, `key_env`,
`models`; plain settings the agent reads (a base URL or model variable) go in `env`. Claude Code works these out from
the code and asks the user what the code can't tell ("Parasail, DeepSeek v4.1"), then gives them `open-mic keys`. On the
agent computer each endpoint's host is the only one allowed for it, its key is "stub", and Runta's gateway swaps the
real key in (`Authorization: Bearer` for OpenAI and compatible APIs, `x-api-key` for Anthropic). The simulated users,
the judge and the fake services are played by the user's own coding agent (`claude -p` or `codex exec` on the playground
computer: no tools, no saved session, an empty folder), so the agent's key is the only one asked for. The fake
service on the agent computer reaches it over a relay the runner polls while the agent takes its turn. A plan that
names `simulator` and `judge` models uses an LLM endpoint for them instead: the plan's `llm`, else the agent's first
OpenAI or OpenAI-compatible one, else OpenAI.

### 5.2 Agent config and adapter (in the user's repo)

`open-mic.yaml`:

```yaml
setup: [pip install -r requirements.txt]     # runs once on the agent computer
start:                                       # long-running processes, started before any conversation
  - { name: server, run: "uvicorn main:app --port 8000", ready: "curl -sf localhost:8000/health" }
adapter: python .open-mic/adapter.py # speaks the protocol below
sandbox: { mode: none }                      # none | local | runta | external (see 5.2.1)
reset: { mode: none }                        # none | command (run: "...") | checkpoint (see 5.4)
llm:
  - provider: openai                         # openai | anthropic
    host: api.openai.com
    env: OPENAI_API_KEY                      # "stub" in the VM; swapped in at Runta's gateway
services:                                    # every outside service the agent calls
  - name: orders
    env: { ORDERS_API_URL: "http://127.0.0.1:7071/orders" }
```

**Adapter protocol.** JSON Lines over stdin and stdout, one process per conversation.

- From the harness: `{"type":"user","text":"…"}`
- From the adapter: `{"type":"agent","text":"…"}`, optionally `{"type":"step","name":"tool","detail":{…}}`, then `{"type":"waiting"}` (its turn is over) or `{"type":"done"}` (it thinks the task is finished). On failure: `{"type":"error","message":"…"}`.

| Agent shape | What the adapter does |
|---|---|
| HTTP agent | Posts each user turn to its endpoint |
| CLI agent | Runs the command per turn, passing the conversation so far |
| In-process agent | Imports it directly |
| Multi-process agent (server, worker, database) | Talks to its API; the `start` list brings the stack up first |

#### 5.2.1 Agents with a sandbox

**The condition:** the agent's LLM calls come from its own process, not from inside the sandbox.

| `sandbox.mode` | How | Locked down? |
|---|---|---|
| `local` | The agent's own local or Docker executor; tools run on the agent computer | Fully |
| `runta` | A small Runta adapter for the agent's sandbox, so each sandbox is its own locked-down Runta computer | Fully; its tokens and network are counted on its own computer |
| `external` | The provider's host is allowlisted and its key swapped at the gateway | Partly: what runs inside the outside sandbox is out of view. The report says so |

Most agents run their LLM loop in their own process. An agent built to run inside a hosted sandbox (E2B, Modal) can run on the agent computer instead, which is a sandbox itself (`local`).

**Unsupported:** an agent whose LLM loop runs on someone else's servers that we can't run ourselves (a fully hosted agent product).

### 5.3 Harness and fake service (`packages/harness`, on the agent computer)

- **Harness.** A long-running process started with `systemd-run` (the SDK's detached exec doesn't stay alive, M0 #4). It listens on a Unix socket; `open-mic-harness start|send|stop` calls arrive through Runta `exec`. Each call returns the agent's messages up to `waiting`, `done` or a timeout.
- **Fake service** on `127.0.0.1:7071`, path `/<service>/…`:
  1. A pinned reply in the brief that matches method + path wins.
  2. Else a recorded reply for this task + request (method, path, body) is replayed.
  3. Else a cheap LLM writes one from the service brief, the task's facts for that service, and the request; the reply must fit the brief's format. It is recorded.
  4. A service with no brief gets a 501 and is logged.
  - **Variation.** The plan's `fake_service.variation` (0 to 1, default 0) is the share of recorded replies written anew each time they are asked for, with the task's facts kept true; the new reply replaces the recorded one. 0 keeps rounds like for like.
  - Recorded replies live in the agent's repo at `.open-mic/recorded-replies.json`, so they travel with the plan and are committed with each round. The reply model is `fake_service.model` in the plan (default: the simulator's model).
  - The harness and the fake service run in one process (`open-mic-harness serve`); each `start` reads the task's briefs and facts fresh from the plan, and `stop` returns the conversation's service calls.
- **Agent environment:** env from the config, stub keys, `OPEN_MIC_TASK_ID`.

### 5.4 Runner (`packages/runner`, on the primary computer)

For each pair:

0. **Reset and prepare.** Reset the agent computer as `reset` says: nothing; a command (e.g. clear its database); or restore the checkpoint saved after setup into a fresh computer (51 s to save once, 16 s per restore; running processes survive; the network lock is re-applied after each restore). Then run the task's `prepare` command, if any, to load the data the task needs.
1. **Start** a conversation on the agent computer, with the task's service facts active.
2. **Open.** The simulated user writes the opening message from the task's opening ask, the persona, and the hidden details (things it knows but the agent has to ask for).
3. **Loop.** The agent replies until waiting or done; the simulated user answers, or ends with `END: satisfied` or `END: gave_up`. Stops at `max_turns` (default 12) or the timeout (default 10 min).
4. **Stop.** Collect fake-service calls and the tail of the agent's stderr.
5. **Record** the pair's time window.

After the round: put Runta's usage events on pairs and price them; have the judge grade each pair; write `state.json`.

**Stop rules** (in the plan; `packages/runner/src/stop-rules.ts`). The rounds end at the first of:

| Rule | Plan field | Default | Enforced how |
|---|---|---|---|
| Target met: the latest round's core and fresh pass rates both reach it | `target_pass_rate` | 0.9 | round_status says the rounds are over; Claude Code writes the report |
| Rounds used | `max_rounds` | none: rounds go on until the target | only when the user asks for a cap; before the budget runs out, or after two rounds without a better core pass rate, Claude Code asks the user (keep going: more budget, or `keep_going`) instead of starting a round |
| Budget spent | `budget_usd` | (required) | the runner cuts the agent computer off; start_round refuses |

**Talk first, then run on its own.** Claude Code on the playground computer calls `rounds_guide` first. Before any
round it shows the user the goals, the numbers (tasks, personas, core and fresh pairs per round), the stop rules and
the progress page link, and asks once: "Start the rounds, or change something first?" After the yes it loops without
asking: start_round → round_status → get_result for each failure → fix by blame → commit_round → next round, until a
stop rule; then write_report and the report in plain words (`.open-mic/<name>/report.md`, the pull request's text). Once rounds have run, it reports where things stand and
carries on.

### 5.5 Budget and tokens

- **Agent tokens, counted by us:** a counting proxy on the agent computer (`open-mic-harness llm-proxy`). `/etc/hosts` sends the agent's LLM hosts (found by Claude Code in the agent's code, listed under `llm:`) to it; it answers with our own certificate, trusted on the agent computer (system store, `SSL_CERT_FILE`, `REQUESTS_CA_BUNDLE`, `NODE_EXTRA_CA_CERTS`), forwards each call to the real host through Runta's gateway and key swap, and records the provider's own `usage` from every reply, JSON or streamed. It works whatever SDK or base URL the agent uses. Tested 2026-12-08 (`probes/llm-proxy-check.ts`): the OpenAI Python client, the OpenAI Agents SDK with a tool, and a Node script with a hard-coded URL and streaming: every call counted, matching each agent's own numbers exactly. Not yet tested: Anthropic, websockets (OpenAI Realtime).
- **Runta's usage events, as a cross-check only:** Runta gateway machine `153aafa5` reports nothing, so they can't be the main count. They are still put on pairs and priced in `core`:
  - `usage.ts` splits each event into separate buckets (input, cache reads, 5-minute and 1-hour cache writes, output). OpenAI's input count includes cached tokens, Anthropic's doesn't.
  - Each event goes to a pair exactly by `provider_request_id` when known, otherwise by when the call started. Events that fit no pair are listed in the report, never dropped. The fake service's own calls are reported on their own line.
  - `prices.ts` prices each request on its own (some models charge more for long prompts). Every built-in price names its source page and the date it was read. A project can add prices in `.open-mic/prices.yaml`; the runner won't start with an unpriced model.
- **Simulated user and judge tokens:** their calls go through the agent computer's harness (`open-mic-harness llm`), so the user's key stays in Runta; our proxy counts them and they are kept apart from the agent's by provider request id.
- **Token-saving check** (plan field `token_saving_check`, default on; shown at plan approval, the user can skip it). After the rounds are over (the target met, the user's cap, or the user stopping after no progress), with budget left:
  1. The counting proxy keeps each successful LLM request it forwards (`/var/log/open-mic-llm-requests.jsonl`, on the agent computer only; the key in it is "stub").
  2. The last round's agent requests (each pair records its agent call ids) are sent again **exactly as sent**, only as a plain reply instead of a stream: once with Runta's token saving off, once on. Same requests, so the difference is the saving. No output cap: with `max_output_tokens: 16`, gpt-5.2 stopped before writing and OpenAI reported 0 input tokens for a 540-token request. A reply counting 0 input tokens is a failed replay, never a measurement.
  3. The core pairs run once with token saving on, for whether the agent still passes.
  4. The report gives input tokens and their cost at the uncached input rate, off vs on, per task, and the core pass rate off vs on.
  - Comparing whole conversations was tried first and is wrong: two core pairs read +14.6% with saving on because one conversation ran longer. Tested 2026-12-08 on the airline agent: the replay with saving off counted 5,375 tokens, exactly the round's originals; with saving on, 5,375 (0%: its tool outputs are small); pass rate 50% both ways.
- **At 80 % of budget:** the progress page shows a warning.
- **At 100 %:** the runner removes the LLM hosts from the agent computer's allowlist (1–3 s) and stops. Claude Code is not affected, because it's on the primary computer. Events arrive within about 10 s (M0 #5), so spending can overshoot by about one pair; the report says so.

### 5.6 Watch page (`packages/progress-page`)

One page where the whole run can be followed. `open-mic progress-page` serves it on the playground computer's public port,
behind a link with a secret token (`?t=…`, then a cookie); the page is built into `open-mic.mjs` as a single HTML file.

- **Claude Code box:** its session as a terminal shows it: what it says, each command and edit (with a small diff),
  the status it reports (`show_status`), the move to the playground computer, each round's commit.
- **Conversation box:** one test. The simulated user by name (from the task's opening) and behaviour, chatting with
  the agent: who is typing, the agent's handoffs, tool calls and notes between its lines, how it ended, the judge's
  verdict with its evidence.
- **Test tiles:** every test of the round as a small box (who, behaviour, task, result). The one talking is lit;
  picking one opens its conversation. Earlier rounds stay one click away.
- **Left rail:** tests passing, a chart where each cell is one test and the target is a line, the goals with their
  tests, spend against the budget, the two Runta computers.
- **Right rail:** each commit on the playground's branch, the agent's own files first; a file opens its diff. The pull
  request once it is open.

**Data.** `GET /api/watch` returns the run as one object (`WatchRun`, `core/watch.ts`): the plan's goals, tasks and
simulated users (never a task's hidden details), the rounds with every pair's turns, Claude Code's events read from its
session log, and the commits only the playground's branch has. The page asks every 2 s; the reply carries an ETag, so
an unchanged run answers "not modified". The progress link's token and home folder paths are stripped from everything
(`redact`).

**Replay.** The same page replays a saved run (`probes/record-run.ts` builds one from a copy of the playground
computer's files; `VITE_DEMO=1` builds the page with it): a timeline of the whole run to drag, play and speed. This is
the hosted demo. Live and replay draw through one function (`snapshot(run, now)`), so they can't drift apart.

**Look.** Plain and flat: neutral greys, hairline borders. Colour only where it means something: green pass, red
fail, amber live. The mark and the OPEN MIC wordmark are off-white; the brand's one colour is the red live light on the microphone mark.

### 5.6.1 Planning from the agent's own data

Claude Code writes tasks from what the agent can actually see (the guide `start_playground` returns, `packages/mcp/src/planning-guide.ts`). An agent's data lives in its own code (demo data: read it), an outside service (the fake service's facts), or its own database (the task's `prepare` command loads it). A task must never ask for something that is already true. Found in M4: the airline agent's data already had LL0EZ6 in seat 23A, so "change LL0EZ6 to 23A" could not pass.

### 5.7 Audit (no signup)

Runta's own suggestion, shaped as the way into the playground. The cue is "audit my agent with open mic"; it needs
our MCP and nothing else: no Runta account, no keys, no network. `scan_repo` gathers the facts and Claude Code writes
`.open-mic/audit.md`, which leads with three numbers:

The code computes only what is the same in every repo; everything that depends on how the agent is built is Claude
Code's reading, with file:line for every claim (agents are built in too many ways for a pattern to tell: decorators, SDK
calls, plain API shapes, registries, tools built at runtime).

| Number | Code computes | Claude Code decides |
|---|---|---|
| Leaked secrets | Key formats (OpenAI, Anthropic, Runta, GitHub, AWS, Google, Slack, Stripe, private keys with their body) in the files git would commit, the whole git history, and `.env` files git doesn't ignore. Always masked (first 6 … last 2); keys in test files marked. A key must start at a word boundary and mix letters and digits | How to say it; rotate first |
| Risky egress | Every host named in a URL outside comments, LLM providers apart, reserved test domains dropped, hosts only in tests marked | Which hosts the agent really calls (not docs, UI assets or test servers), including ones from config |
| Token waste | From a request log the user already has (OpenAI Responses, Chat Completions, Anthropic Messages): tokens in tool outputs of the kinds Runta's token saving trims (big JSON arrays, logs, search results, git diffs), at 4 characters a token, an upper bound | Without a log (a repo has none): each tool the agent can call and what it returns, with the line that shows it |

First Claude Code finds the agent; when the repo holds several, it lists them and asks which one. It then gives the agent at a glance (SDKs, models, tools, entry points, environment variables by name) and two to four goals the
playground would test, proposed from the code. It ends with the way in: "test my agent with open mic", which needs
a free Runta account; the playground guide reads `audit.md` first.

### 5.8 Final report and PR

Branch `open-mic/<playground>`. Commits: one per round (`open-mic <playground> round <n>: …`), holding the changes to the agent's code and nothing else. Open Mic's own files (`open-mic.yaml`, `.open-mic/`: the plan, the adapter, the seed data, the report) are never committed: git ignores them through `.git/info/exclude`, and the repo's `.gitignore` is not touched.
The PR body gives the score per round (core and fresh), tokens and cost per task before and after, remaining failures with their blame, suggestions, and a link to the progress page. The plan stays in the user's folder, so a re-run is one command.

**How the PR is opened: the user's own GitHub login, plain `git` and `gh`.** Setup reads the laptop's `gh auth token`
and stores it as Runta secrets; Runta's gateway adds it to the playground computer's requests to `api.github.com`
(for `gh`) and to `github.com/<owner>/<repo>` (for `git`, this repo only). That computer holds only a stub
(`GH_TOKEN`, a git credential helper), so the token never sits on it. Setup also points the copy's `origin` at
GitHub and records the PR's base (the laptop's branch if GitHub has it, else the default branch) in
`/opt/open-mic/github.json`. No connect step, no Runta GitHub app. If gh isn't signed in on the laptop, the
rounds run without a PR. The rounds guide gives Claude the exact commands: push `open-mic/<playground>`,
`gh pr create` into the base. **Runta gets the credit:** the body opens with "Tested and fixed on Runta against
simulated users", and it carries the `tested-on-runta` label. The PR's author is the user. Tested 2026-12-09: setup in
78 s; on the playground computer `gh api user` → the user, `git ls-remote` and `git push --dry-run` worked, git on
another repo was refused, and no token was on the computer. (Runta's GitHub app was dropped: after an uninstall and
reinstall, Runta kept the repo on the deleted installation.)

### 5.9 Named playgrounds

One repo can hold several playgrounds, one per goal ("never change the wrong booking", "refunds follow policy").
`open-mic.yaml` (how to run the agent) and `.open-mic/prices.yaml` are shared by all of them;
each playground has its own:

| What | Where |
|---|---|
| Plan | `.open-mic/<name>/plan.yaml` |
| Rounds | `.open-mic/<name>/state/` |
| Report data | `.open-mic/<name>/report.json` |
| Report, in plain words | `.open-mic/<name>/report.md` |
| Git branch | `open-mic/<name>` |
| Computers | `open-mic-agent-<repo>-<hash>--<name>`, `open-mic-playground-<repo>-<hash>--<name>` |

Names are lowercase words joined by single hyphens, up to 30 characters (`wrong-booking`), so `--` splits a computer
name back into repo and playground: Runta computers have no labels, and `open-mic list` reads everything from names.
`<hash>` is six hex characters of the repo's first commit, the same on every computer. Every MCP tool takes
`playground`, defaulting to the repo's only one; with several, the tool says which names exist.

### 5.10 The open-mic window

`open-mic`, run in the agent's repo, opens one terminal window: the user's own Claude Code on the left, the Open Mic
panel on the right, and a header with the ◆ Open Mic mark, the playground, and where Claude Code is running.
It is tmux on its own server (`tmux -L open-mic`, no user config), so the user's tmux is untouched; running `open-mic` again
reopens it, and `open-mic` offers to install tmux with Homebrew when it's missing.

The panel has four tabs (Tab or 1–4): **Now** (below), **Audit** (audit.md, readable), **Plan** (goals, tasks with their
last result, simulated customers) and **Rounds** (each round's pass rates and failures). `open-mic` starts Claude Code with
`OPEN_MIC_WINDOW=1`, so the Open Mic tools tell it the panel runs `open-mic` commands: it says "Your move is in the panel
on the right: click it and press Enter", never "your own terminal", and keeps its messages short (the plan as tables).

Now shows only what matters now: a step tracker (Audit, Plan, Keys, Agent computer, Rounds, PR), the user's move
as a card (red when it's theirs, with the command; grey while Claude Code works), and at most a progress bar and one
number. Below it, the Audit, Plan and Rounds views: ↑↓ picks a task or a failure and Enter opens its details in place, under
its line (the task's customer, what they hold back, what success means; a failure's conversation), Enter or Esc folds
them, and ↑ past the first item goes back to YOUR MOVE. `l` opens the link. On YOUR MOVE, Enter
(or a click) opens the move in place, under its line, while Claude Code's pane stays as it is: signing in or a key
shows what it's for, where to make it and how it's kept, takes the key hidden, checks it with its provider (the same
checks as `open-mic login` and `open-mic keys`, in `key-flows.ts`), saves it, and closes (`panel-form.ts`). `c` moves Claude Code to the
playground computer (`open-mic connect --in-window` in the left pane, the inner tmux bar hidden). The panel works its view
out from facts (`window-view.ts`, pure and tested): the repo's files every second, Runta every 15 to 30 seconds, and,
once the playground computer exists, the live state its progress page serves, every 3 seconds.


### 5.10.0 The map

The Run view's first screen, and its Map tab (4) afterwards: a labelled diagram of the run. Your laptop (audit, plan,
sign-in), an arrow for the move, Runta holding the playground computer and the locked-down agent computer with the
test conversations going between them, an arrow for the fixes, and GitHub. The box Claude Code is in is lit. It also
says what a round is, what is needed, and why the "Bypass Permissions" question on the playground computer is safe.
In a pane too narrow for the boxes it falls back to the same steps as a list. The window gives the panel half its width.

### 5.10.1 The plan form

Before anything is spent, Claude Code calls `confirm_plan` and waits. The panel's Plan tab becomes a form (keys or
mouse), and every part says what it does:

- **Tasks** and **simulated users** tick on and off (`skip` in the plan; at least one of each stays on). A simulated
  user is a person: a name of their own (`name`) and a way of behaving (`behaviour`). Each task names the one user who
  plays it every round (`user`). Where the agent's own data names the customer, that person is one of the users and
  their tasks are `user_fixed`: never dealt to anyone else, and that user can't be switched off while they are on.
- **Shuffled tests a round** (`fresh_per_round`): extra tests where a task is played by a user other than its own,
  new pairs each round.
- With outside services: **replies that change** (`fake_service.variation`) and **calls that fail**
  (`fake_service.faults`: a rate, the kinds allowed — down 503, slow, error 500, garbled, rate limited 429 — and the
  services that may also refuse with 401 or 403). A failed call is logged as a fault and the judge is told it was on
  purpose: it grades how the agent handled it (said so, invented nothing), never blames the fake service for it.
- **Confirm and start** answers Claude Code, which carries on; **Ask Claude Code to change it** sends it back to ask.

Each change is written to the plan file at once, in place. After the confirm the Plan tab shows the same choices
under "Between rounds".

### 5.11 Leaving and coming back

Once the run is on the playground computer it needs nobody watching, and the Run view says so, with the two commands
(both work in the window's Commands tab):

- **`open-mic logoff`** closes the window on this machine. Claude Code and the rounds keep going on Runta (they live in
  tmux on the playground computer). It refuses while Claude Code is still on the laptop, where closing would stop it.
- **`open-mic`** in the repo comes back: it finds the playground computer and opens Claude Code there as it was left, beside
  the same Run view.
- **`open-mic shutdown`** ends everything for the repo. It lists what it will remove and waits for the word `shutdown`:
  this repo's playground and agent computers (found by their exact names; any run in progress dies with them), the
  Runta secrets Open Mic stored (LLM keys, the GitHub token, the playground's Runta token), its own SSH key,
  the Runta sign-in on this machine, and the window. It warns about commits that exist only on the playground computer.
  The keys and sign-in are shared by every repo's playgrounds, so they stay while another repo's computers remain.
  The repo itself (plan, audit, anything pushed) is never touched.

Neither computer sleeps or stops by itself: they run until `open-mic shutdown`.

## 6. Data model (`packages/core`)

`Persona { id, name, clarity, expertise, patience, tone, language, behaviours[], voice }`
`ServiceBrief { name, about, reply_format, pinned_replies[] }`
`Task { id, title, goal_ids[], opening, hidden_details[], success_criteria[], service_facts { <service>: text }, prepare?, max_turns?, timeout_s? }`
`AgentConfig { setup[], start[], adapter, llm[], services[], sandbox, reset: none | command{run} | checkpoint }`
`Plan { version, goals[], personas[], services[], tasks[], seed, fresh_per_round, target_pass_rate, max_rounds, budget_usd, simulator { model }, judge { model }, fake_service? { model } }`
`Pair { task_id, persona_id, kind: core|fresh }`
`Turn { role: user|agent|step, text, at }`
`Verdict { pass, reason, blame: agent|simulator|fake_service|harness, evidence[] }`
`PairResult { pair, status, turns[], started_at, ended_at, usage { input, cache_read, cache_write_5m, cache_write_1h, output, usd }, service_calls[], verdict? }`
`Round { n, commit?, results[], core_pass_rate, fresh_pass_rate, usd }`
`PlaygroundState { playground_id, agent_computer_id, primary_computer_id, progress_url, status, budget { limit_usd, spent_usd }, rounds[] }`

## 7. Credentials

- No key is ever pasted into chat. `open-mic login` (Runta API key) and `open-mic keys` (the LLM endpoints' keys) read from the terminal with hidden input, check each key with its provider before saving, and say how it is kept.
- Provider keys become Runta secrets. The agent computer gets `stub` values plus gateway swaps, never Runta's `environment` secrets, which put the **real** value in the VM.
- **Runta token on the laptop:** a file only the user can read (`~/.config/open-mic/credentials.json`, mode 600). It can't be a Runta secret there: Runta secrets are write-only, and reading anything from Runta needs the token first.
- **Runta token on the playground computer:** never inside it. `setup_playground_computer` stores it as the Runta secret `open-mic-runta`, and the playground computer gets a secret rule for `api.runta.com`: it sends "stub", Runta's gateway puts in the real token. Tested 2026-12-07: without the rule, "stub" got 401; with it, 200; the computer held no token.
- **That rule covers only the playground's own agent computer** (`path_pattern: /v2/runtimes/<agent computer id>*`). The playground Claude runs commands without asking (`--dangerously-skip-permissions`, with `IS_SANDBOX=1` since it runs as root), so any command there could use the token; with the path limit it reaches that one agent computer and nothing else in the account. Setup writes the agent computer's name, id and key ids to `/opt/open-mic/agent-computer.json`, so the tools never need to list computers or secrets. Tested 2026-12-08 from the playground computer: its agent computer 200; another computer, `/v2/runtimes`, `/v2/secrets`, `/v2/events` all 401; `setup_agent_computer` run there by our MCP completed every step.
- This repo commits no credentials. `.env.example` lists names only.

## 8. Real vs faked (for the memo)

| Real | Faked |
|---|---|
| Runta computers, network allowlist, secret swap, token counting | Outside services the agent calls (LLM-written, then replayed) |
| The agent's LLM calls, the simulated user, the judge | — |
| Claude Code's fixes, the git commits, the PR | — |
| Two real open-source agents: OpenAI's airline support demo (`openai/openai-cs-agents-demo`, MIT) and the smolagents server example (`huggingface/smolagents`, Apache-2.0). No planted flaws | — |

## 9. Cut from v1

- Agents that wait on terminal stdin
- Agents usable only through a UI
- Agents whose LLM loop runs inside an outside provider's sandbox (5.2.1)
- Parallel pairs, and one computer per pair
- Hard-coded service hosts (would need `/etc/hosts` plus a local CA)
- Providers other than OpenAI and Anthropic
- Teams, accounts, and a hosted multi-user progress page

## 10. Growth loop and signals

**Loop:** the free audit gets the agent's code read → the playground needs Runta → the PR lands in a repo the team reviews, with the report and a progress page link → reviewers run the audit on their own agents → the plan stays in the repo, so every later change is a reason to run it again.

**Signals:** audit → `setup_agent_computer` conversion; the share of PRs merged; the core pass-rate lift per playground.

## 11. M0 results

From `probes/m0-runta-checks.ts` (#4–#7) and the Fennec checks the user ran (#1–#3), 2026-12-06. "Fennec's computer" is the primary computer under the `fennec` host (§3.2).

| # | Question | Result | What the design does |
|---|---|---|---|
| 1 | Does Fennec move the user's own Claude Code session (history, login, uncommitted changes, MCPs) to Runta? | **The session, yes; files and MCPs, no.** The cloud Claude (hostname `runta`) had the history and the user's subscription with no sign-in. Its folder is `~/.fen/<session>` and is empty: files stay on the Mac and are reached over an ssh route Fennec provides. Local MCP servers are not copied, by design. `claude --continue` started the cloud session but failed to attach (; `fen attach` works). **Lid closed: yes** — Mac in deep sleep 20:41–21:01; a cloud loop logged 90 ticks, largest gap 10 s, and Claude reported at 20:44 | Both hosts get a working copy of the repo on the primary computer. Under the `fennec` host, resume with `fen attach` if `--continue` errors |
| 2 | Does an MCP run on Fennec's computer and reach the Runta API? | **Yes, once installed there** (`claude mcp add -s user`, persists across sessions). Its network is open and `api.runta.com` answers it | `move_to_cloud` installs our MCP on the primary computer under both hosts |
| 3 | Is Fennec's computer a runtime in the user's Runta account? | **Yes.** "Fennec", `clean` image, idle sleep disabled | The `fennec` host reads its runtime id; our code treats it like any Runta runtime |
| 4 | Long-running processes, `exec` speed, public port with an allowlist | **Yes.** `systemd-run` keeps a process alive (the SDK's detached exec doesn't). `exec` round-trip 0.29–0.37 s. A port is served at `https://<port>-<runtime-id>.runta.dev` with the allowlist on | Harness runs under `systemd-run`; the runner talks to it through `exec`. The port URL is public, so the progress page link carries a secret token |
| 5 | Usage event timestamps and lag | **Precise.** Each `llm_usage` event has model, timing and `provider_request_id`; all were visible within 9 s | Exact matching by `provider_request_id`, timing as fallback |
| 6 | Does an idle-sleep computer sleep during a round? | **Yes, if nothing calls in.** A busy process doesn't count as activity, so it froze; an inbound request woke it in 8.5 s | Agent computer's idle sleep is off during rounds, on between them |
| 7 | Can a Runta computer run Docker? | **Yes.** Docker 29.10.1 preinstalled, running as root | Multi-process agents can use docker compose in `start` |

### Still to verify (before the milestone that needs it)

- `open-mic connect`: a terminal into a Runta computer from the laptop (Runta's ssh support), and Claude Code's sign-in from there (M10).
- ~~Runta's gateway swapping a secret on calls to `api.runta.com`~~: works (§7).
- GitHub push from the playground computer for the PR (M10).
