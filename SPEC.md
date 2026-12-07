# Agent Playground — spec

Test your AI agent against simulated users, fix what fails, and get a PR.
It runs on Runta, and your own Claude Code does the thinking.

Status: draft for approval, 2026-12-06. Anything marked **(M0)** is not yet
verified and has a fallback; see "Open questions" at the end.

---

## 1. Who it is for and the trigger

**User:** a developer who builds an agent of their own (a support bot, a
research agent, an internal ops agent) with a common SDK: OpenAI Agents SDK,
Vercel AI SDK, LangGraph, or plain API calls. They already use Claude Code.

**Trigger:** they changed the agent (a new prompt, a new tool, a cheaper model)
and they don't know what broke. Testing it means typing at it by hand, against
real services, with real keys, while watching the bill. Clean test prompts
pass. The failures come from real people: vague asks, changed minds, pushback,
and questions the agent forgets to ask.

**What they want to say:** "Make sure it books meetings without stopping to
ask twice, and cut its token use", and come back to a PR.

## 2. The journey

| Step | Where | What the user does | What they see |
|---|---|---|---|
| 1. Audit (no signup) | Their Claude Code, laptop | `claude mcp add agent-playground …`, then "audit my agent" | `audit.md`: hosts the agent calls, secrets it reads, tools it exposes, model and rough cost per task, risks (keys readable by tools, unbounded loops, no egress limit) |
| 2. Goals → plan | Same chat | States goals in plain words | Claude Code drafts `.agent-playground/plan.yaml`: 15–30 tasks, 3–6 personas (differing in clarity, patience, tone and language, such as an angry customer or someone mixing Hindi and English), success criteria, fake service replies, and an adapter for their agent. The user reads it once and approves |
| 3. Lab up | Same chat + their terminal | Signs up to Runta, runs `apl key set openai` in their own terminal (the key never goes into chat), sets a budget | A bench computer on Runta boots with their repo, and a board link appears |
| 4. Go to the cloud | Terminal | Before leaving, `lab_up` puts a working copy of the repo and our MCP on Fennec's cloud computer (§11 #1, #2). The user resumes the same session there with `claude --continue` via Fennec, then closes the laptop | Nothing. That's the point |
| 5. Rounds | Runta | Opens the board link whenever they like | Task × persona grid filling in, per-round scores, tokens per task, budget used, every transcript |
| 6. PR | GitHub | Reviews the PR | One commit per round, a final report, and the plan committed as a reusable test suite |

## 3. Architecture

```
 ┌───────────────────────────── computer A: the user's Claude Code ─────────────────────────────┐
 │  laptop during the audit and plan; Fennec's Runta cloud computer for the rounds (M0)         │
 │                                                                                              │
 │  Claude Code (the user's own session, own login)                                             │
 │     │  reasons: writes plan, adapter, fixtures; reads failures; fixes code; opens the PR     │
 │     ▼                                                                                        │
 │  agent-playground MCP  ── enforces: schema, seeded pairs, budget, one commit per round       │
 │     │                                                                                        │
 │  runner (detached)  ── simulated-user LLM + judge LLM, writes state.json                     │
 │     │                                                                                        │
 │  board server (published port, token in the link)                                            │
 └─────┼────────────────────────────────────────────────────────────────────────────────────────┘
       │ Runta API: create, exec, files, egress, secrets, events
       ▼
 ┌───────────────────────────── computer B: the bench (sealed) ─────────────────────────────────┐
 │  harness daemon ── starts the user's adapter per conversation, relays turns (JSON lines)     │
 │  fixture mock server 127.0.0.1:7071 ── fake external services, logs unmatched calls          │
 │  the user's agent (their repo, their code)                                                   │
 │  egress: allowlist = LLM provider hosts only · key in VM = "stub", swapped at the gateway    │
 │  Runta counts every LLM call made here → tokens per task                                     │
 └──────────────────────────────────────────────────────────────────────────────────────────────┘
```

**Split of work.** Claude Code reasons; the platform enforces invariants.
Claude Code writes everything that needs judgment: tasks, personas, fixtures,
the adapter, the fixes, commit messages and the report text. The MCP and
runner do only deterministic work: they validate, seed, run, count, cut off
spending, and commit when told.

## 4. Decisions (with reasons)

1. **Two computers, not one.** On one machine:
   - The agent under test gets Claude Code's GitHub and LLM access, because Runta's egress rules and key swaps apply to the whole computer.
   - Its token count mixes with Claude Code's, because Runta counts per computer.
   - The budget cut-off would also cut Claude Code.

   One computer per task is cut: it buys parallelism and isolation that v1 doesn't need, and costs a boot per task.
2. **Fake services serve fixed replies (fixtures), not live LLM replies.** Claude Code writes the replies while planning, and they count as AI-generated.
   - Fixed replies make rounds comparable: the same request gets the same reply in round 1 and round 4.
   - They cost nothing per call.
   - A call nobody wrote a reply for returns 501 and is logged as "unmocked". The judge sees it, and Claude Code adds a reply before the next round.
   - Live LLM mocks would also run on the bench and mix into its token count.
3. **Random but seeded.**
   - Every round re-runs the same **core** pairs, so a score change means a fix worked.
   - Each round also adds a few **fresh** pairs nobody has fixed for. That catches overfitting.
   - The score is the core pass rate. The fresh pass rate is shown next to it.
4. **Pairs run one at a time in v1.** Runta reports tokens per computer, so per-pair numbers come from non-overlapping time windows. Parallel runs would blur them.
5. **The judge gives every failure a blame:** `agent`, `simulator` (the persona broke character or misled), `mock` (a missing or wrong fixture) or `harness`. Only `agent` failures are fixed in the agent's code. The others are fixed in the plan.
6. **One commit per round, through a tool.** `commit_round` refuses a second commit for the same round, so the PR history reads as rounds.
7. **The simulated user and the judge use a cheap model on the user's own key.** It counts against the same budget. Their tokens are counted from the API responses, apart from the agent's.
8. **The user's agent stays theirs.** The lab touches it in two places: an adapter file and an `agent-playground.yaml`, both written by Claude Code and committed in the PR.

## 5. Components

### 5.1 MCP server (`packages/mcp`)

Installed with one command: `claude mcp add agent-playground -- npx agent-playground-mcp`.
It ships an `instructions` text and a prompt (`/mcp__agent-playground__lab`)
that walks Claude Code through the journey.

| Tool | Needs Runta | What it does |
|---|---|---|
| `scan_repo` | no | Deterministic facts for the audit: LLM SDKs and models used, env vars read, hosts named in the code, tools the agent declares, entry points |
| `check_plan` | no | Validates `plan.yaml` and `agent-playground.yaml` and returns errors. Lists the core pairs for the seed and the services that have no fixtures |
| `lab_up` | yes | Puts a working copy of the repo on Fennec's computer when it runs there (§11 #1). Creates or reuses the bench, uploads the repo, runs setup, sets the egress allowlist, stub env vars and swap rules, starts the harness, and returns the bench id and the board link. Safe to run twice |
| `key_status` | yes | Says whether the provider key secret exists. Keys are set with `apl key set` in the user's terminal, never through chat |
| `try_pair` | yes | Runs one pair now and returns the transcript. Used to debug the adapter and fixtures before a round |
| `start_round` | yes | Starts round N (core plus fresh pairs) in the detached runner and returns immediately |
| `round_status` | yes | Waits up to N seconds, then returns progress or the round summary |
| `get_result` | yes | Returns one pair's full transcript, verdict, tokens and unmocked calls |
| `commit_round` | no | Commits staged changes as round N (one per round) and syncs the repo to the bench |
| `lab_report` | no | Writes the final report data (scores per round, tokens, cost, open failures). Claude Code writes the prose |
| `lab_down` | yes | Deletes the bench |

Claude Code opens the PR itself with `gh` and the user's own git credentials.

### 5.2 Agent config and adapter (in the user's repo)

`agent-playground.yaml`:

```yaml
setup: [npm ci]                              # runs once on the bench
start:                                       # long-running processes, started before any conversation
  - { name: db, run: "pg_ctl start -D /var/pg", ready: "pg_isready" }
  - { name: server, run: "npm run start", ready: "curl -sf localhost:8787/health" }
adapter: node .agent-playground/adapter.mjs  # speaks the protocol below
sandbox: { mode: local }                     # none | local | runta | external (see 5.2.1)
llm:
  - provider: openai                         # openai | anthropic
    host: api.openai.com
    env: OPENAI_API_KEY                      # set to "stub" in the VM; swapped at the gateway
services:                                    # every external service the agent calls
  - name: calendar
    env: { CALENDAR_API_URL: "http://127.0.0.1:7071/calendar" }
```

**Adapter protocol.** JSON Lines over stdin and stdout, one process per conversation.

- From the harness: `{"type":"user","text":"…"}`
- From the adapter: `{"type":"agent","text":"…"}`, then optionally `{"type":"step","name":"tool","detail":{…}}`, then either `{"type":"waiting"}` (its turn is over) or `{"type":"done"}` (it thinks the task is finished). On failure: `{"type":"error","message":"…"}`.

Claude Code writes the adapter in whatever language suits the agent:

| Agent shape | What the adapter does |
|---|---|
| HTTP agent | Posts each user turn to its endpoint |
| CLI agent | Runs the command per turn, passing the conversation so far |
| In-process agent | Imports it directly |
| Multi-process agent (server, worker, database: Sailor's shape) | Talks to its API. The `start` list brings the stack up on the bench first |

#### 5.2.1 Agents with a sandbox

Many agents run tools in a sandbox (E2B, Daytona, Modal, Docker).

**The condition:** the agent's LLM calls come from its own process, not from inside the sandbox. Sailor meets it: its loop runs in the worker, and the sandbox only runs tools. Agents that meet it are supported in one of three ways:

| `sandbox.mode` | How | Sealed? |
|---|---|---|
| `local` | The agent's own local or Docker executor. Tools run on the bench, which is already a sandbox | Fully |
| `runta` | A small Runta adapter for the agent's sandbox contract (for example Anchor's `SandboxProvider`), so each sandbox is its own Runta computer with an allowlist and key swap | Fully. The sandbox's tokens and network are counted on its own computer |
| `external` | The provider's host is allowlisted and its key swapped at the gateway | Partly. The key is safe and the agent's LLM tokens are counted, but what runs inside the outside sandbox is out of view. The report says so |

**Unsupported:** an agent whose whole LLM loop runs inside an outside provider's sandbox.

### 5.3 Bench harness and mocks (`packages/harness`)

- **Harness daemon.** Started once with `execDetached`, and listens on a Unix socket. `apl-harness start|send|stop` calls arrive through Runta `exec`. Each call returns the agent's messages up to `waiting`, `done` or a timeout.
- **Fixture mock server** on `127.0.0.1:7071`.
  - It serves the active task's fixtures, matched on service + method + path, with an optional body match.
  - Anything unmatched gets a 501 and is logged.
  - Agents reach it through the base-URL env vars in `agent-playground.yaml`. Agents with hard-coded hosts would need an `/etc/hosts` entry plus a local CA; that's cut from v1.
- **Run as the agent:** env from the config, stub keys, `APL_TASK_ID`.

### 5.4 Runner (`packages/runner`)

For each pair:

1. **Start.** Begin a conversation on the bench with the task's fixtures active.
2. **Open.** The simulated user writes the opening message. Its inputs are the task's opening ask, the persona card, and the hidden details (things it knows but the agent has to ask for).
3. **Loop.**
   - The agent replies until it is waiting or done.
   - The simulated user answers, or ends with `END: satisfied` or `END: gave_up`.
   - The loop stops at `max_turns` (default 12) or at the timeout (default 10 min).
4. **Stop.** Collect unmocked calls and the tail of the agent's stderr.
5. **Record** the pair's time window.

**After the round:**
- Read Runta's `llm_usage` events for the bench, assign them to pairs by time window, and price them.
- Have the judge grade each pair: pass or fail, a reason, a blame, and quoted evidence.
- Write `state.json`.

### 5.5 Budget and tokens

- **Agent tokens:** Runta's `/v2/events` `llm_usage` events for the bench, put on pairs and priced in `core`:
  - `usage.ts` splits each event into disjoint buckets (input, cache reads, 5-minute and 1-hour cache writes, output). Runta passes each provider's own counting through: OpenAI's input includes cached tokens, Anthropic's doesn't (FRICTION #25).
  - Each event goes to a pair exactly by `provider_request_id` when the adapter reports it, otherwise by when the call started (pairs run one at a time). Events that fit no pair are listed in the report, never dropped.
  - `prices.ts` prices each request on its own, because long-context rates depend on that request's prompt size (Claude Haiku 5.5 above 100K, gpt-5.4 and gpt-5.5 above 272K). Every built-in price names its source page and the date it was read.
  - A project can add prices in `.agent-playground/prices.yaml`; Claude Code looks up unknown models on the web.
  - The runner won't start with an unpriced model.
- **Simulated user and judge tokens:** from the API responses.
- **At 80 % of budget:** the board shows a warning.
- **At 100 %:**
  - The runner removes the LLM hosts from the bench allowlist (takes 1–3 s, FRICTION #3) and stops.
  - Claude Code is not affected, because it's on computer A.
  - Events arrive within about 10 s (M0 #5), so spending can overshoot by about one pair. The report says so.

### 5.6 Board (`packages/board`)

A static page that reads `state.json`. It's served by the runner behind a link with a random token **(M0: where the port is published)**.

- **Header:** lab name, status, current round, budget meter, core and fresh pass rates.
- **Round cards:** for each round, the score, tokens per task, cost and commit.
- **Grid:** tasks × personas, coloured pass / fail / running / blamed-elsewhere.
- **Pair drawer:** the transcript as a chat, the persona card, the verdict, the blame, tokens, and unmocked calls.

The design gets a mock for approval before it's built.

### 5.7 Audit (no signup)

`scan_repo` gathers the facts and Claude Code writes `.agent-playground/audit.md`. It runs locally with no Runta account. It ends with what the lab would check, which is the hand-off to step 2.

### 5.8 Final report and PR

Branch `agent-playground/<date>`. The commits:

1. The plan, adapter and config.
2. One commit per round.
3. The report.

The PR body and `AGENT_PLAYGROUND_REPORT.md` include:
- the score per round, core and fresh
- tokens and cost per task, before and after
- remaining failures, each with its blame
- suggestions
- a link to the board

The plan stays in the repo, so a re-run after the next change is one command.

## 6. Data model (`packages/core`)

`Persona { id, name, clarity, expertise, patience, tone, language, behaviours[], voice }`
(tone: calm, warm, curt, angry, anxious; language: a BCP 47 tag or a mix such as "hi+en")
`Fixture { service, method, path, match?, status, body }`
`Task { id, title, goal_ids[], opening, hidden_details[], success_criteria[], fixtures[], max_turns?, timeout_s? }`
`Plan { version, goals[], personas[], tasks[], seed, fresh_per_round, max_rounds, budget_usd, simulator { model }, judge { model } }`
`Pair { task_id, persona_id, kind: core|fresh }`
`Turn { role: user|agent|step, text, at }`
`Verdict { pass, reason, blame: agent|simulator|mock|harness, evidence[] }`
`PairResult { pair, status, turns[], started_at, ended_at, usage { input, cached, output, usd }, unmocked[], verdict? }`
`Round { n, commit?, results[], core_pass_rate, fresh_pass_rate, usd }`
`LabState { lab_id, bench_id, board_url, status, budget { limit_usd, spent_usd }, rounds[] }`

## 7. Credentials

- No key is ever pasted into chat. `apl key set` reads it from the terminal with hidden input and stores it as a Runta secret.
- The bench gets `stub` values plus gateway header swaps. It never uses Runta's `environment` secrets: those put the **real** value in the VM (FRICTION #12, #18).
- This repo commits no credentials. `.env.example` lists names only.

## 8. Real vs mocked (for the memo)

| Real | Mocked |
|---|---|
| Runta runtimes, egress allowlist, secret swap, token counting | External services the agent calls (fixtures) |
| The agent's LLM calls, the simulated user, the judge | — |
| Claude Code's fixes, the git commits, the PR | — |
| Two sample agents with planted flaws, shown in the demo as such | — |

## 9. Cut from v1

- Agents that wait on terminal stdin
- Agents usable only through a UI
- Agents whose LLM loop runs inside an outside provider's sandbox (5.2.1)
- Parallel pairs, and one computer per pair
- Live LLM mocks
- Hard-coded service hosts
- Providers other than OpenAI and Anthropic
- Teams, accounts, and a hosted multi-tenant board

## 10. Growth loop and signals

**Loop:**
1. The free audit gets the agent's code read.
2. The lab needs Runta.
3. The PR lands in a repo the team reviews, with the report and a board link.
4. Reviewers on other agents run the audit on theirs.
5. The plan stays in the repo, so every later agent change is a reason to run it again.

**Signals:**
1. Audit → `lab_up` conversion.
2. The share of PRs merged, and the core pass-rate lift per lab.

## 11. Open questions (M0 checks)

Results from `probes/m0-bench.ts` (#4–#7) and the Fennec checks the user ran (#1–#3), 2026-12-06.

| # | Question | Result | What the design does |
|---|---|---|---|
| 1 | Does Fennec move the user's own Claude Code session (history, login, uncommitted changes, MCPs) to Runta? | **The session, yes; files and MCPs, no.** The cloud Claude (hostname `runta`) had the history (it recalled the codeword) and the user's subscription with no sign-in. Its folder is `~/.fen/<session>` and is empty: the repo stays on the Mac, and the cloud Claude reaches it over an ssh route Fennec provides (it read the uncommitted ` M notes.txt` there). Local MCP servers are not copied, by design (`internal/setup/native_accounts.go`); claude.ai connectors and plugins are. `claude --continue` started the cloud session but failed to attach with "launch reservation mismatch" (FRICTION #23; `fen attach <session>` works). **Lid closed: yes.** Lid shut 20:39, Mac in deep sleep 20:41–21:01 (`pmset` log); a background loop on the cloud logged 90 ticks with a largest gap of 10 s, and Claude wrote its report at 20:44 | The ssh route to the Mac dies with the lid, so `lab_up` puts a working copy of the repo on Fennec's computer (git clone from the remote, or an upload of the tree) and every later step (rounds, commits, PR) uses that copy. Until the Fennec fix ships, the README says resume with `fen attach` if `--continue` errors |
| 2 | Does our MCP run on Fennec's computer and reach the Runta API? | **Yes, once installed there.** `claude mcp add -s user …` run inside the cloud Claude wrote to `/root/.local/fennec/native/claude/.claude.json`; a fresh cloud session listed the server as connected (16 tools). The computer's egress is open (denylist, empty) and `api.runta.com` answers it exactly as it answers the Mac | The setup step installs our MCP on the cloud computer as well as the laptop. The Runta token must reach that computer too: open for M3 (a file written by `apl login` there, never through chat) |
| 3 | Is Fennec's computer a runtime in the user's Runta account? | **Yes.** `GET /v2/runtimes` lists it as "Fennec" (`clean` image), with idle suspend disabled, so it stays up (and bills) with the lid shut | Runner and board run on it; no third computer. The bench is still a separate runtime we create |
| 4 | Detached harness, `exec` speed, published port with an allowlist | **Yes.** `systemd-run` keeps a process alive (the SDK's `execDetached` doesn't, FRICTION #21). `exec` round-trip is 0.29–0.37 s. The port is served at `https://<port>-<runtime-id>.runta.dev` with the allowlist on | Harness runs as a systemd unit, and the runner talks to it through `exec`. The port URL is public, so the board link carries our own token |
| 5 | Usage event timestamps and lag | **Precise.** Each `llm_usage` event has `occurred_at_unix_millis` (34 ms after the call ended, by the VM's clock), `payload.timing` (start and end) and `provider_request_id`. All 5 events were visible within 9 s of the last call | Assign tokens to pairs by request timing, or exactly by `provider_request_id`. No gap between pairs is needed |
| 6 | Does a suspend-mode bench sleep during a round? | **Yes, if nothing calls in.** A busy process doesn't count as activity, so the runtime froze (FRICTION #22). An inbound port request woke it in 8.5 s, and its processes resumed | The bench's idle suspend is off while a round runs and back on afterwards. The board link wakes a suspended bench |
| 7 | Can a Runta VM run Docker? | **Yes.** Docker 29.10.1 is preinstalled on the Ubuntu 24.04 image, running as root; `hello-world` runs | Multi-process agents can use docker compose in their `start` list |
