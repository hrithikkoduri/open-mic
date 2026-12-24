# Decisions

Each design decision, why we made it, and what showed it was right. Added as we go.

## Security

### 1. LLM keys never enter the agent computer
The agent computer holds `stub` as its key. Runta's gateway swaps in the real key on the way out (a secret rule per
LLM host). **Why:** the agent's code, its dependencies and anything a test makes it run never see the key. **Rejected:**
Runta's `environment` secrets, which put the real value inside the computer.

### 2. Keys are typed only in the user's own terminal
`open-mic login` (Runta token) and `open-mic key set <provider>` (LLM key) read hidden input. Never chat. `open-mic key set` asks the
provider whether the key works (list models, free) before saving. **Why:** keys in chat end up in transcripts; a bad key
found at save time beats a failed round later.

### 3. The agent computer's network is locked to its LLM hosts
Egress allowlist: only the LLM hosts in `open-mic.yaml`. Outside services go to our fake service on the same
computer. **Why:** a test can't reach a real system or leak anything out.

### 4. The playground computer's Runta token reaches only its own agent computer
Its secret rule for `api.runta.com` has `path_pattern: /v2/runtimes/<agent computer id>*`. Setup writes the agent
computer's name, id and key ids to `/opt/open-mic/agent-computer.json`, so the tools never list computers or
secrets. **Why:** the playground Claude runs commands without asking (decision 22), so any command there could use the
token; with the path limit the worst it can touch is that one agent computer. **Shown:** from the playground computer,
its agent computer 200; another computer, `/v2/runtimes`, `/v2/secrets`, `/v2/events` 401; our MCP ran
`setup_agent_computer` there end to end (2026-12-08).

### 5. The progress page is public but locked
Runta publishes the page at `https://8080-<runtime id>.runta.dev`. The link carries a 24-byte random token; the first
visit sets an HttpOnly cookie and drops the token from the address bar. Page text is only ever set as text (no HTML
injection from transcripts); pair names are checked so a request can't read files outside the state folder.
**Shown:** 200 with the token, 401 without.

## Measurement

### 6. We count tokens ourselves, at the network level
A counting proxy on the agent computer sits between the agent and its LLM hosts and reads the token usage from every
reply (plain JSON and streamed). It works for any agent in any language, with no change to the agent.
**How it sees HTTPS (the certificate):** the agent's traffic to `api.openai.com` is encrypted, and the usage numbers are
inside it. At setup the agent computer gets its own certificate authority (made there, never leaves it), added to the
computer's trusted list (`update-ca-certificates`) and to the variables Python, Node and curl read (`SSL_CERT_FILE`,
`REQUESTS_CA_BUNDLE`, `CURL_CA_BUNDLE`, `NODE_EXTRA_CA_CERTS`). `/etc/hosts` points the LLM hosts at the proxy, which
shows a certificate for `api.openai.com` signed by that authority, reads the reply, logs the usage
(`/var/log/open-mic-llm-calls.jsonl`) and passes it on unchanged to the real host, where Runta's gateway still
swaps in the key. **Why:** Runta's usage events miss calls: its gateway machine `153aafa5` records none, and a computer
keeps its gateway for life. Runta's numbers stay only as a cross-check.

### 7. Cost is split four ways
Agent, fake service, simulated user, judge, matched by each call's provider request id, priced from a table (the repo
can add models in `.open-mic/prices.yaml`; an unpriced model is an error, never $0). **Why:** the report says
what the agent costs, not what testing it costs.

## Test quality

### 8. Core and fresh pairs
A pair is one task played by one persona: one conversation. Each round runs **core pairs**, picked once from the plan's
seed and the same every round, and **fresh pairs** (`fresh_per_round`, default 5), new combinations each round.
Pass rates are kept apart, and the target needs both. **Why:** core pairs show whether a round got better or worse;
fresh pairs catch fixes that only work on the tests Claude has already seen.

### 9. Hidden details
Each task lists what the simulated user knows but says only when asked (a confirmation number). **Why:** that is how we
test whether the agent asks instead of guessing.

### 10. The judge assigns blame
Strict JSON verdict: pass, reason, evidence, and blame on the agent, the simulated user, the fake service or the
harness, grounded in the transcript and the agent's own logs. **Why:** the fix goes in the right place (agent code vs
plan). **Shown:** an early judge invented details; grounding rules fixed it.

### 11. Tasks are grounded in the agent's real data
Tasks name bookings, users and orders that exist where the agent looks, or are created by the task's `prepare` command
or the fake service's facts. **Shown:** a task asked to move LL0EZ6 to seat 23A, which it already had; it could never pass.

### 12. The fake service answers in a fixed order
A pinned reply, then a recorded one, then an LLM writing from the plan's brief for that service. No brief: 501, never an
invented answer. **Why:** outside services are faked without the user writing fixtures, and a missing brief is loud.

### 13. Strict schemas
Unknown fields in the plan or config are errors. **Shown:** a `user_goal` field was silently dropped before.

## Works for any agent

### 14. The adapter speaks JSON Lines
The agent's side: a small adapter in its own language, user line in, agent replies and tool steps out. The config lists
setup commands and long-running processes with ready checks. **Why:** any agent fits, including multi-process ones
(server, worker, database, sandbox) like Sailor.

### 15. Long-running processes run under systemd
**Shown:** the Runta SDK's detached exec let processes die; `systemd-run` keeps them up.

## Self-healing

### 16. Every failure says what to do next
Tools return the failed step, the error and the next action. Before each pair, crashed services are restarted and
reported with their logs; the agent's own logs go to the judge. **Why:** Claude Code fixes and retries without a human.

## The platform enforces, Claude reasons

### 17. Limits live in the tools
Budget warning at 80%; at 100% the agent computer's LLM hosts are removed. start_round refuses past `max_rounds` or with
the budget spent. One commit per round. Stop when core and fresh both reach `target_pass_rate`. **Why:** limits hold
whatever Claude decides.

## The journey

### 18. Two computers
The agent runs on a locked agent computer; Claude Code and the rounds run on a playground computer. **Why:** closing the
laptop doesn't stop the rounds, and the agent is isolated from the thing fixing it.

### 19. Named playgrounds, no local state
One playground per goal, each with its own plan, state, branch (`open-mic/<name>`) and computers. Computer names
carry the repo folder, its first-commit hash and the playground (`open-mic-<role>-<repo>-<hash>--<name>`); `--` never appears
in a slug, so names split back. **Why:** Runta computers have no labels; `open-mic list` reads everything from names.

### 20. The conversation moves with the user
Setup copies the laptop conversation to the playground computer; Claude Code resumes it there. tmux keeps it running;
`open-mic connect` reattaches. **Shown:** resume works from another folder, even with the conversation cut off mid tool call.

### 21. The cue is plain words
"open mic" in the user's sentence; the skill and MCP instructions send Claude Code to `start_playground`. No
slash command. **Shown:** a headless Claude Code given only "Test my agent in open mic: …" called it first.

### 22. Everything mode on the playground computer
The playground Claude runs with `--dangerously-skip-permissions`: the user approves the plan once and the rounds run to
the end without stopping. Claude Code refuses that flag as root unless `IS_SANDBOX=1` says the machine is a throwaway
sandbox; the playground computer runs as root, so the launch script sets it. Safe because of decisions 1 and 4.
**Shown:** without `IS_SANDBOX=1`, refused; with it, runs. **Rejected:** asking for each tool call (rounds stall when the
laptop closes); MCP tools and edits only (stalls on any shell command, such as running the agent's tests).

## Token saving

### 23. The token-saving check is the last step of the plan
After the rounds stop on the target or max rounds, the core pairs run once more on the final code with Runta's token
saving on (`token_saving_check`, default on). It is shown at plan approval with its cost; the user can skip it. It is a
round marked `token_saving`, so start_round, round_status, get_result and the progress page work unchanged, and it never
counts toward the stop rules. The rounds themselves run with token saving explicitly off, so they measure the agent as
it is. **Shown (2026-12-08, airline agent):** the switch works on an existing computer (PATCH `llm_token_saving_policy`),
the agent ran with it on, it was off again after, and the network stayed locked.
**Found wrong:** comparing whole conversations doesn't measure the saving. Two core pairs read +14.6% tokens with saving
on, because one conversation simply ran longer (2,387 → 3,077 tokens) while the other was flat (2,308 → 2,303). A
conversation's length varies run to run more than token saving changes it. **Next:** measure on the same requests.

### 24. The saving is measured by replaying the same requests
The counting proxy keeps each successful LLM request it forwards (on the agent computer only; the key in it is "stub").
The check sends the last round's agent requests again, exactly as sent, once with token saving off and once on; then
runs the core pairs with saving on only for whether the agent still passes. **Why:** same requests, so the difference
is the saving and nothing else; conversations vary more run to run than saving changes them (decision 23).
**No output cap:** capping replies at 16 tokens looked cheaper, but gpt-5.2 then stopped before writing anything and
OpenAI reported 0 input tokens for a 540-token request, which undercounted the replay by one call per conversation. A
reply counting 0 input tokens is now a failed replay, never a measurement. **Shown (2026-12-08, airline agent):** the
replay with saving off counted 5,375 tokens, exactly the round's originals, task by task; with saving on, 5,375 (0%,
because this agent's tool outputs are small); pass rate 50% both ways; token saving back off and the network locked after.

## Found, to fix

### F1. A shallow clone's identity changes when it is unshallowed
Computer names carry a hash of the repo's first commit (decision 19). In a shallow clone (`git clone --depth`), "first
commit" is wherever the history was cut, so fetching more history changes the hash and orphans the playground's
computers. Found 2026-12-08: both airline test repos are shallow; GitHub refused a push from one ("did not receive
expected object"), and unshallowing it would have renamed its computers. **To fix:** detect a shallow clone
(`git rev-parse --is-shallow-repository`) and say so at setup, or identify the repo another way.

## The PR

### 25. The PR goes through Runta's GitHub, with plain git and gh
The user connects GitHub to their Runta organization once and picks the repos; setup binds the repo to the playground
computer; `git` and `gh` there use `runta-secret-stub`, swapped for the real token by Runta's gateway. The rounds guide
gives Claude the exact commands. **Why:** no GitHub token is ever typed or stored by us; the token reaches only the
repos the user picked (another private repo was invisible, 404); `gh` is already on Runta's image and Claude knows it.
**Rejected:** a GitHub token of the user's swapped in by us (the fallback, not needed); a GitHub MCP server (an extra
install for nothing `gh` can't do); our own `open_pr` tool (its only extra was enforcing the branch and base, which setup
records and the guide spells out). **Shown (2026-12-08):** push and PR from a bound computer; the whole PR step from a
playground computer opened a PR into the recorded base.

### 26. Runta gets the credit on the PR
The PR's author is Runta's GitHub app (`runta-integration`); the body opens with "Tested and fixed on Runta against
simulated users"; the label is `tested-on-runta`; the title just says what changed. **Why:** this is Runta's growth
product: every merged PR shows reviewers what Runta did, and the label counts PRs it produced. Our own GitHub App as the
author was rejected: its tokens are signed per request with a private key, which needs a service of ours running.

### 27. Setup hands over the GitHub link instead of failing
If the repo isn't connected to Runta, setup still finishes, makes a fresh connect link and tells Claude to give it to
the user, to open in their own browser. **Shown:** a passkey can't be approved in an embedded browser (the first link
failed there).

## The way in

### 28. The zero-signup audit is Runta's suggestion, shaped as the door to the playground
"Audit my agent in open mic" runs `scan_repo` with no Runta account, no keys and no network, and Claude Code
writes `audit.md` leading with three numbers: leaked secrets, risky egress (hosts besides the LLM provider), and token
waste estimated from a trace the user already has. It ends with goals the playground would test and the way in.
**Why:** Runta's brief suggests a zero-signup audit; ours quantifies what it can without an account, and its estimate
and the playground's exact replay (decision 24) tell one story before and after signup. **Kept honest:** the waste is an
estimate and an upper bound (characters ÷ 4; Runta's trimming rules aren't published); keys are always masked.
**Found and fixed (2026-12-08, on the airline repo):** two "OpenAI keys" were CSS ("ma**sk-ima**ge-…") in a committed
build file, now ruled out by a word boundary and the letters-and-digits rule; a docs link in a comment counted as a host,
now comment lines are skipped; tool decorators spanning several lines were missed (1 of 11 found), now all 11 are.
**Shown (2026-12-08, as a stranger):** a fresh clone of the airline repo, no Runta token and an empty config folder;
headless Claude Code told only "Audit my agent in open mic" plus a request log. It called `scan_repo`, read the
code, and wrote `audit.md` in 9 turns ($0.37): no secrets, one outside host (the chat UI's script), about 0% token waste
(96 tool outputs, about 1,147 tokens, all short strings), and four goals grounded in the code. One of them, "never acts on
a made-up booking" (`agents.py` fills in a random confirmation number when none is known), is the cause behind the
IR-D204 wrong-booking failure the playground had found.

### 29. Installed from a built package file, with one setup command
`npm install -g` the package file, then `open-mic setup` adds the MCP server (user scope) and the skill to Claude Code. The
package holds only what runs: three bundled files (`open-mic`, the MCP server, the harness) and the skill, about 850 kB.
Until it is on npm, each version's package file is attached to a GitHub release of the repo.
**Why not install straight from the GitHub source:** npm builds a GitHub clone with an inner `npm install`, and the
outer `-g` leaks into it through `npm_config_*` environment variables, so the build tools land in the global folder and
the build fails; with a workaround it installed, but without `dist/`. The package file is also exactly what `npm
publish` will upload, so this tests the real package. **Also from the test:** building on install (`prepare`) made
npm warn that it blocked an install script, so the build runs on pack (`prepack`); and the MCP was registered with
Homebrew's versioned node path, which `brew upgrade node` deletes, so setup now registers `node` by its stable name.
**Shown (2026-12-08, as a stranger):** a clean home folder and npm install folder, no checkout. The README's commands
installed v0.1.1 from the GitHub release (no warnings), `open-mic setup` registered the MCP and the skill (twice, safely),
and headless Claude Code with only that MCP said "Audit my agent in open mic" on a fresh clone: the MCP
connected and `audit.md` was written in 8 turns ($0.35), the same findings as decision 28.

### 30. Open Mic is a Claude Code plugin, and setup checks it
`open-mic setup` installs the package as a Claude Code plugin (the package folder holds the MCP server, the skill and the
plugin files) instead of `claude mcp add` plus a copied skill, then checks Claude Code has it: the plugin is enabled and
the server, started as the plugin starts it, lists its tools. `open-mic status` shows the same check. If the tools are
missing in a session, the skill tells Claude Code to send the user to `open-mic setup` and a new session.
**Why:** in the first live run (2026-12-08), the `claude mcp add` entry in `~/.claude.json` was gone 3 minutes after
setup (Claude Code's own backups show it missing at 11:46:05), so the desktop session had no tools and suggested
"adding a connector". What erased it wasn't found: an open session doesn't (reproduced), and the desktop app loads a
registered server fine. A plugin is Claude Code's standard way to ship a local MCP server with a skill (Playwright,
Linear and Serena in the official list do it), and it is recorded in `~/.claude/settings.json`, not `~/.claude.json`.
**Why local, not a hosted connector:** the audit and setup read the user's repo and git history, and a hosted server
would have to hold every user's Runta token.
**Shown (2026-12-08):** in a clean home over an old-style install, setup removed the old entry and skill copy, installed
the plugin and passed its check, twice; on the real laptop, the desktop app's own Claude Code binary, started with the
app's flags in the airline repo, loaded the plugin's server (connected, 15 tools) and the skill.

### 31. Token waste without a trace: read what each tool returns
A repo has no traces, so for a first-time user the audit's token-waste line was empty. Now `scan_repo` always reads
each tool's code for what it returns: one of the four kinds Runta's token saving trims (big JSON arrays, logs, search
results, git diffs), short text, or unknown, with the line that shows it. A trace, when the user has one, still adds
the token estimate. **Why not guess a number:** sizes need real conversations; the playground's replay measures them
exactly, which is the reason to sign up. **Shown (2026-12-08):** on the airline repo with no trace, all 11 tools came out
as short text, matching the real log (about 12 tokens per tool output), and headless Claude Code wrote "none of the 11
tools return output Runta trims ... expect little saving" (10 turns, $0.39).

### 32. The audit's code computes only what is the same in every repo (replaces 31)
Keys (fixed formats), hosts named in URLs, and the token estimate from a request log (fixed provider formats) are code.
Finding the agent, its tools, what each returns, and which hosts it really calls is Claude Code reading the repo, with
file:line for every claim; with several agents it asks which one. The SDK, model, tool and entry-point patterns and the
tool-output classifier (31) were removed. **Why:** run on Sailor, the patterns found 0 tools (Sailor writes tools as
`{ name, parameters }` objects and calls providers through `anchor-ai-sdk`), listed non-models (o2, o5, o9), 95 hosts
mostly from tests, and two "private keys" that were only the header in tests. Adding Sailor's shape would only overfit
to two repos: agents are built in too many ways. **Also fixed:** a private key needs its body; keys in tests are marked;
reserved test domains (.example, .test) are dropped. **Shown (2026-12-08), three agents built three ways, every checked
claim matching the code:** the airline agent (Python, OpenAI Agents SDK; 16 turns, $0.56: the 10 tools the agents can
call, where the pattern had counted 11, and two new risks); LangChain's react-agent-js (TypeScript, LangGraph; 14 turns,
$0.36: 8 of 8 claims right, one line number off by one; it saw search_knowledge returns search results); Sailor
(TypeScript, plain tool objects, anchor-ai-sdk): it listed 5 agents and asked which one (8 turns, $0.30); for the
in-product assistant (11 turns, $0.81) it found 4 of 5 tools return kinds Runta trims (read_file adds a git diff of up to
8,000 characters; list_repositories has no limit), the two outside services, and that closing the panel sends a pending
write.

### 33. `open-mic login` and `open-mic key set` walk a first-time user through
Each says what the key is for and where it lives, gives the steps with the real links (Runta: sign up at
dashboard.runta.com, $50 in free credits and no card, then Settings → Runta API Keys; OpenAI: platform.openai.com/api-keys;
Anthropic: platform.claude.com/settings/keys), opens the page when the user presses Enter, checks the pasted key with
its provider before saving (three tries, saying what was wrong), and ends with the next command. And Claude Code's first
reply to "test my agent in open mic" says, before anything else, that the playground runs on Runta, what the
user needs, and to run `open-mic login` now while it writes the plan. **Why:** in the live run the user was told to run `open-mic
login` with no idea what Runta was, where the key comes from, or that sign-up is free. **Facts from runta.com and its
docs** (2026-12-08): every page links "Start free with $50 credit" to dashboard.runta.com/login; keys are made in
Settings → Runta API Keys and start with rt. **Shown:** a wrong paste, a refused key and a real key, in that order, end
signed in; three refused OpenAI keys save nothing; `key set` before `login` says to sign in first.

### 34. The agent's LLM is a list of named endpoints; `open-mic keys` asks for exactly what's needed
`open-mic.yaml`'s `llm` names each endpoint the agent calls: `kind` openai, anthropic or openai-compatible (any
API speaking OpenAI's format: OpenRouter, Parasail, vLLM), `base_url`, `key_env`, `models`; plain settings go in `env`.
Claude Code works them out from the code and asks the user what the code can't tell ("Parasail, DeepSeek v4.1"), then
gives one command, `open-mic keys`, which asks for each missing key, checks it with the endpoint (and that the models exist,
suggesting the closest names), asks again if refused, and stores it as a Runta secret named for the endpoint. The
playground's own models use the agent's OpenAI or OpenAI-compatible endpoint (Chat Completions with a strict schema,
plain JSON mode where refused), so only an Anthropic-only agent needs a second key. **Why:** the user asked for it, with
that example; agents like Sailor's call OpenRouter-style endpoints and couldn't be set up. **Checks:** OpenRouter lists
models without checking the key, so for compatible endpoints a one-token call per model proves the key and the model.
**Shown (2026-12-08):** real OpenAI, Parasail and OpenRouter answers (key accepted; wrong keys refused; a wrong model
named with close matches); on Runta, setup, a scripted conversation and a full pair with the new config.

### 35. Rounds run only on the playground computer
`start_round` refuses anywhere else; if `setup_playground_computer` fails, Claude Code tells the user and stops.
**Why:** in the live run the playground computer failed to install (a v0.1.8 bug: the tools copy lacked
`package.json`), and Claude Code quietly ran the rounds on the laptop: no hand-off, no progress link, rounds that die
when the laptop sleeps. **Shown (2026-12-08):** after the fix, the playground computer installs (the plugin on, its
tools answering, 14 steps in about a minute).



### 36. `open-mic` opens a window: Claude Code beside a panel that says what's happening
One tmux window (its own server, so the user's tmux is untouched): their own Claude Code on the left, the Agent
Playground panel on the right, a header with the mark and where Claude Code runs. The panel shows only the step, the
user's move (with the command, which Enter runs in place) and one number; details on `?`. **Why:** in the live run the
user couldn't tell which step they were on, when the work moved to the playground computer, or where to watch. **Not
an app around Claude Code:** Claude Code is itself a full-screen terminal app, and drawing it inside another TUI means
writing a terminal emulator; tmux panes run the real thing. **Design:** mocked first, every state checked as images
and for alignment, approved, then built from the same renderer. **Shown (2026-12-08):** in a real tmux window on a test
repo the panel worked out the Keys step by itself, Enter ran `open-mic keys` zoomed to the whole window, Ctrl-C cancelled
it, and a key brought the panel back.

### 37. The plan is short and shown as tables; the panel holds the details
8–12 tasks (two or three per goal, each testing something different, most likely to fail first), 3–5 customers, 3 new
pairs a round. Claude Code shows the plan as three small tables (goals, tasks, customers) and one line of run settings,
then one question; the panel's Plan tab shows it all the time, with each task's last result. **Why:** the first plan in
the window had 19 tasks and a wall of text: rounds of about 20 minutes, and nothing the user could take in. With 10
tasks a round takes about ten minutes and each task is 10% of the score, still steady against a 90% target.


### 38. Signing in and keys open in place, under YOUR MOVE
Enter or a click on a YOUR MOVE step (sign in, a key) opens it inside the panel, right under its line, above the views:
what the key is for, where to make it (a click opens the page), how it's kept, then a hidden field. The key is checked
with its provider, saved, and the step closes after a moment, saying what it saved. Claude Code's pane never moves.
`open-mic login` and `open-mic keys` stay for plain terminals and share the same checks and wording (`key-flows.ts`), so the
two never disagree. **Why:** zooming the panel over the whole window hid Claude Code and the plan mid-conversation; the
user wanted the step to grow where it is and go away once done. **Shown (2026-12-08):** in a test tmux window, Enter
opened the sign-in step in place, a made-up key got Runta's refusal inline with nothing saved, Esc closed it, and the
key step while signed out said to sign in first.

### 39. A task or a failure opens in place, and Enter goes where the cursor is
Enter on a task (or a failure in Rounds) shows its details right under it in the list, with a violet rule down their
left; Enter or Esc folds them, and while they're open ↑↓ moves them to the next item. Enter acts on YOUR MOVE until
the user moves into the list with ↓, and ↑ past the first item hands it back. **Why:** the user pressed ↓ to a task
and Enter opened YOUR MOVE instead, and a separate detail view meant switching away from the plan and back. Keys that
arrive together (fast presses, key repeat) are split and each acts; before, they were dropped as one unknown key.
**Shown (2026-12-08):** in a test tmux window ↓↓ Enter opened the second task in place, ↓ moved the details, Esc
folded them, ↑↑↑ came back to YOUR MOVE and Enter opened sign-in.

### 40. Rounds go on until the target; the budget is the only limit, and Claude Code asks before passing it
No fixed number of rounds (`max_rounds` stays only as a cap the user asks for). Before a round that likely won't fit
in the budget left (the average round so far), Claude Code stops and asks to add budget, with the amount; after two
rounds in a row with no better core pass rate than before, it stops and asks whether to keep going (`keep_going`).
If a round does hit the budget mid-way, the agent computer is cut off, and the next round after a raise opens its LLM
hosts again. **Why:** the user pointed out that 4 rounds was arbitrary; a cap by budget matches what they agreed to
spend, and the no-progress rule keeps the budget from going on fixes that aren't working.

### 41. One identity per simulated user: who they are comes from the task
Personas are ways of behaving, named by the behaviour ("Calm and precise"), never a person's name; the task names the
person (Taylor Lee, from the agent's own data). The simulated user is told "How you behave" and "Who you are and what
you want", and the judge reads USER lines. The panel shows which user plays each task (its core pair), and "each
round: each task with the user shown, plus 3 new pairs". **Why:** the user saw Taylor Lee in a task and Priya in the
users list: the simulated user was told it was Priya while holding Taylor Lee's booking, so a careful agent that checks
names would have been scored as failing.

### 42. open-mic opens with a welcome
`open-mic` starts Claude Code with the message "Start Open Mic", and the welcome tool answers it: what Agent
Playground is, that they are on their laptop and where the repo stands, the five steps with what each needs, that
nothing is spent before a plan and budget are approved, then one question with options that fit the repo (audit first
on a fresh repo; plan the tests after an audit; carry on with a playground part-way). **Why:** Claude Code opened empty
and the user had to know what to type.

### 43. Claude Code reads only inside the repo; the key step stays listed until stored
Every guide (the server's instructions, the audit, the planning guide, the skill) tells Claude Code to read the repo
and its own environment only, never `find /` or the home folder. The panel keeps "Add the key" under YOUR MOVE after
signing in, until the key is stored (without a command until the config names the LLM). **Why:** in the fresh run
Claude Code ran `find / -name chatkit` for over a minute and macOS asked the user for Documents, Photos, Music and
network drives; and the key step vanished the moment the user signed in, then would have come back later.

### 44. Start goes straight to Runta; Claude Code moves there by itself; NOW says what and why
The laptop does only the free part (audit, plan) and, on Start, creates the two computers: the playground computer's
setup now creates the empty agent computer first (it needs the user's full Runta key; the playground computer's key
reaches only that computer). Installing the agent, the first test and the rounds happen on the playground computer
(setup_agent_computer, try_pair and run_pair refuse on the laptop), and the rounds start without a second yes. In the
open-mic window the panel moves Claude Code there by itself a few seconds after setup (no `c`), then shows "type /login
once" until Claude Code there reports in. A NOW block in the panel (and the progress page's data) shows what is
happening and why: Claude Code calls `show_status` at each step, and setup writes its checklist with a reason per
step. Every message ends with a "Next:" line. The tracker's fourth step is "Runta". **Why:** the user found the
laptop-then-hand-off order confusing and asked for a simple journey that explains itself: audit, plan, straight to
the playground computer, a link to watch.

### 45. The custom Runta image is blocked
Built (`runta image build`, 7 min 54 s) from Ubuntu 24.04 with Node, Claude Code and tmux; a computer from it never
booted, while a stock one did in 17 s. Runta doesn't document what an image must start FROM. Setup
stays on the `clean` image. Images are private per account and take ~8 min to build, so a first run could never use
one anyway; it would only speed up later runs.

### 46. GitHub is settled first, on the laptop, and the tool waits for the user
On Start: check_key → connect_github → setup_playground_computer. connect_github gives the link, then waits (up to five
minutes) while the user finishes on GitHub, so there is no "say done" and no setup run twice; setup refuses to create
anything while GitHub isn't connected, unless the user chose to go without a pull request (`without_pr`). When Runta
lists the repo under a GitHub installation that no longer exists, connect_github says so plainly and
offers going on without a PR. The panel's "press c" shows only once Claude Code has started on the playground
computer. **Why:** in the fresh run the user connected GitHub and was told twice it wasn't connected (Runta's stale
record), every recheck reran the whole setup, and the panel offered to "go back" to a computer Claude Code had never
moved to.

### 47. A link the user must open goes under YOUR MOVE
When a tool needs the user to open a page (connecting GitHub), it writes the link into the activity, and the panel
lists it first under YOUR MOVE with the full address; Enter or a click opens it in the browser. **Why:** Claude Code
condensed the message holding the GitHub link into one "· summary" line, so the user was asked to open a link they
couldn't see.

### 48. The PR opens with the user's own gh login, kept in Runta; no GitHub connect step
Setup stores the laptop's `gh auth token` as Runta secrets and adds key-swap rules for `api.github.com` and for
`github.com/<owner>/<repo>`; the playground computer holds only a stub, so Claude Code there runs plain `git push` and
`gh pr create` as the user. Runta's GitHub app, `connect_github` and the binding are gone. **Why:** the user asked
for normal gh operations, set up on the laptop before the move; Runta's GitHub app left the repo stuck on a deleted
installation. **Shown (2026-12-09):** setup 78 s; `gh api user` gave the user; `git ls-remote` and
`git push --dry-run` worked for the repo, git on another repo was refused, and no token was on the computer.

### 49. The window's look, a commands area, and coming back
A two-row header: an outline rhombus (violet left, amber right) and AGENT (violet) PLAYGROUND (amber) in a small pixel
font, with "Claude Code on · your laptop / the playground computer" on the right; one divider colour; panes titled
Claude Code, Run view and Commands. The Commands area is a shell under the Run view for `open-mic status`, `open-mic list`,
`open-mic --help`, fine while the rounds run. Once the work runs on the playground computer the Run view says the window
can be closed; `open-mic` in the repo then reopens it with Claude Code back on the playground computer. The panel redraws
in place and skips unchanged frames. **Why:** the user saw the panel flicker, half-coloured borders, a plain title,
no place to run commands, and no way to know they could leave and come back.

### 50. The audit ends with a question: what to test
After writing the audit, Claude Code asks with AskUserQuestion which goal the first playground tests (the goals it
proposed, riskiest first), then starts the playground on the pick. It never tells the user to type a phrase. **Why:**
the audit ended with 'say "test my agent in open mic"', which the user rightly found backwards: the agent
should lead.

### 51. Connecting attaches the SSH key to the playground computer, and a failed move keeps its pane
`open-mic connect` registers Open Mic's own SSH key (with `--name`) and attaches it to the playground computer over
REST before ssh. The automatic move retries in place: if connecting fails, the pane shows the error and
"press Enter to try again" instead of closing. **Why:** the first live hand-off failed on the ssh key, tmux closed
Claude Code's pane, and the panel slid into its place under the "Claude Code" title.

### 52. YOUR MOVE: facts plus Claude Code's own moves; panel steps reach Claude Code by themselves
YOUR MOVE keeps the steps the panel can see for itself (signing in, keys, a link to open, logging in after the move),
and adds moves only Claude Code knows: `show_move` puts "answer my question on the left" or "approve the plan" there,
and `show_move` with done clears it (a newer show_status also retires it). `wait_for_user` lets Claude Code wait on
the panel's steps and carry on the moment they are done, so the user never has to say "done"; nothing is typed into
Claude Code for them. YOUR MOVE and NOW are boxes with a segment travelling round the border. **Why:** the user asked
whether YOUR MOVE should be the agent's to set; fact-based steps can't drift, so the agent adds rather than replaces.

### 53. The watch page: Claude Code and the conversation side by side, one data object, live and replay
The progress page became a watch page: Claude Code's session and the live test conversation as two boxes, the
round's tests as tiles below, the score on the left, the changes (commits, files, diffs) on the right. The server
gives the whole run as one object (`/api/watch`); a saved run replays through the same page with a timeline (the
hosted demo). Simulated users show as people: the name from the task, a face whose expression is the behaviour,
typing dots. **Why:** the user wanted to watch "an actual world": the fixes streaming, the diffs, and the simulated
users talking, in one view, not a list of rounds to click through.

### 54. The watch page's look: neutral and flat, colour only for meaning
Neutral greys, hairlines, small corners. Green and red are pass and fail, amber is live, the brand's two colours stay
in the wordmark. No glows, gradients, tinted cards, moving borders, shimmer, pixel labels or per-person colours.
**Why:** the first version (violet accents, gradients, travelling borders) looked "vibe coded" to the user; it has to
look like a real tool.

### 55. The page's commits: only what the playground's branch added
`/api/watch` lists the commits on `open-mic/<name>` that no other branch (local or remote) holds, with their
diffs. With no other branch to compare against it shows none rather than the repo's whole history.

### 56. Leaving: `open-mic logoff`, `open-mic` to come back, `open-mic shutdown` to end everything
Once the run is on Runta the Run view says it runs on its own and names the commands. `open-mic logoff` closes the window
and leaves everything running; `open-mic` reopens the same run. `open-mic shutdown` deletes the repo's two computers, the stored
keys, the SSH key, the sign-in and the window, after listing them and waiting for the word `shutdown`. Shared keys stay
while another repo's playground still runs. **Why:** the user asked for a clear way to leave a run going, come back
to the same view, and one command that removes everything; before this the playground computer could only be deleted
with Runta's own CLI, and both computers ran (and billed) until then.

### 57. A hard-coded service address becomes a setting
When an agent hard-codes an outside service's address, Claude Code changes that one line to read an env var that
falls back to the real address, and says so in the PR. **Why:** the fake service is reached through an env var;
Dexter (the next test agent) hard-codes its data service, and the guide had no rule for that.

### 58. Service replies can vary between rounds, on a scale the user sets
`fake_service.variation` in the plan, 0 to 1: the share of recorded fake-service replies written anew each time, still
true to the task's facts. Default 0, so rounds stay comparable. **Why:** the user wanted the replies that stay fixed
across rounds to shift, by how much they choose, so the agent meets different service data.

### 59. Simulated users are named people, each task has its own, and the shuffle is the old "new pairs"
A simulated user has a name of their own and a behaviour; every task names the one user who plays it each round.
Where the agent's data names the customer, that person is one of the users and their tasks can't go to anyone else.
The shuffle the user asked for (different tasks with different users) is the existing extra pairs each round, now a
dial. **Why:** the user wanted each simulated user to be a separate person tied to a task; behaviours without names
(decision from the first live run) made one name show up with three behaviours on the watch page.

### 60. The plan is confirmed in a form in the panel, not in chat
`confirm_plan` turns the Plan tab into a form (keys and mouse): tick tasks and users, turn the dials (shuffled tests,
service data that changes, service calls that fail and how, 401/403 per service), confirm. Every part says what it
does. Claude Code waits and carries on by itself. **Why:** the user wanted to choose these himself, see up front
what each one means, and confirm in the panel rather than answer a chat question.

### 61. Service faults are a dial, and the judge knows they are on purpose
`fake_service.faults`: a rate, the kinds allowed, and the services that may also refuse with 401 or 403. Off by
default. The judge is told a fault is the test's doing and grades how the agent coped. **Why:** from the Agent Lab
work in Sailor (perturbations); 400-type errors already come from the model-written replies.

### 62. Watch page: Sailor's avatar sets, compact test cards, square corners, monospace interface
The agent is DiceBear's Voxel Bot and the users are Lorelei portraits on soft round grounds, as in Sailor. Test cards
are two lines, pane headers one line, corners 2-4px, the interface in Geist Mono with small capital labels; what
people say stays in a sans. **Why:** the user rejected two robots and pointed at Sailor's picker; then asked for more
room for the chat, sharper corners and "computer" type.

### 63. A test is a conversation: follow-ups in the plan, and two rules on how it can end
A task can list `follow_ups`: what the user goes on to ask after the first answer. The simulated user raises them one
at a time and checks the last reply against everything they wanted before ending. Two rules in code: a message that
ends with a question never ends the conversation as satisfied, and no conversation ends before the agent has replied
once. check_plan warns about a task with neither hidden details nor follow-ups, and about a simulated user with no
behaviours. **Why:** in the first Dexter run 10 of 11 conversations were one question and one answer; one ended
"satisfied" on a complaint, and one ended before the agent spoke and was still judged a pass.

### 64. Every simulated-user reply carries a status: continue, satisfied or unsatisfied
The simulated user's model returns a message and one of three statuses. The conversation goes on with `continue` and
stops on `satisfied` or `unsatisfied`, which are only ever the judgment that ends it. The user's design. Before it,
ending was an optional marker on the last line, and the model put "satisfied" on messages that still asked for
something: 7 of 14 conversations in the first Dexter round were cut before the agent could act ("Not all of them. NVDA
only."). **Why this and not a second check call:** I first added a follow-up call that asked whether the last message
still wanted something. Replaying those 14 conversations through the real model with the three statuses, all 7 chose
continue and none chose satisfied while still asking, so the extra call was removed. Two free rules stay: no ending
before the agent has replied once, and no satisfied ending on a message that ends with a question.

### 65. The counting proxy never takes this computer's own address
Setup stops systemd-resolved reading /etc/hosts and rejects a 127.x answer when it looks up the real LLM hosts.
**Why:** on the second setup of an agent computer (after round 1's commit) a stale lookup returned 127.0.0.1, the
proxy forwarded to itself, and all 16 tests of round 2 failed with a certificate error. Reproduced on a throwaway
computer.

### 66. A map of how a run goes: the first screen and a tab of its own; the window splits 50-50
The Run view opens on a labelled diagram: your laptop (audit, plan, sign-in), Runta with its two computers (the
playground computer Claude Code moves to, and the locked-down agent computer), the arrows between them, GitHub at the
end, and what a round is. The box Claude Code is in is lit. It stays reachable as the Map tab (4). The window now
gives the panel half its width. **Why:** the user met Claude Code's "Bypass Permissions" question on the playground
computer with only our text to go on, and asked for one clear picture of where the session moves, where the agent
runs and how it all flows; the diagram says why that question is safe to accept.


### 67. The window keeps Claude Code 82 columns; the panel takes the rest of its half
A new window still splits in half, but the panel gives up columns until Claude Code has 82 (when the window is wide
enough for both). **Why:** Claude Code's sign-in link on the playground computer is 79 characters. At 50-50 on a
163-column terminal Claude Code had 77, the last two characters fell onto a second line, and opening the link gave
claude.ai's "This link is not valid · Missing client_id parameter". Reproduced in a separate Claude Code on the
playground computer (the link is 79 characters at every width); the user's pane was widened to 82 and the link sat on
one line.

### 68. The product is Open Mic; it is `open-mic` everywhere
Agent Playground became Open Mic. One spelling everywhere it is typed or stored: the `open-mic` command (was `apl`),
the npm package `open-mic`, the GitHub repo, the Claude Code plugin and MCP server, the files in the user's repo
(`.open-mic/`, `open-mic.yaml`, `OPEN_MIC_REPORT.md`), the branch `open-mic/<playground>`, the Runta computer and
secret names, the config folder (`~/.config/open-mic`) and the environment variables (`OPEN_MIC_*`). The cue is "test
my agent with open mic". "Playground" stays as the word for one goal's test setup and for the playground computer.
**Why:** `agent-playground` is taken on npm, and "Agent Playground" is already a feature name at Microsoft,
DigitalOcean and HCL. The user chose Open Mic, knowing openmic.ai is a voice-agent product, and bought open-mic.dev.
npm refused the unhyphenated package name at publish as "too similar to existing package openai" (a check that only
runs when publishing; `npm view` had shown the name free); the hyphenated `open-mic` was accepted (0.1.70,
2026-12-09). The first rename used the unhyphenated spelling for the command and files; the user asked for one
spelling, so everything followed the package.

### 69. The Live look: off-white, a microphone mark, the live light's red
The violet and amber are gone. The mark is a microphone (rounded head in a cradle, stem and foot) with a red light
beside it that says the mic is on; the wordmark and the mark are off-white. In the window the header is four rows
instead of three, so the mic is eight pixels tall and the letters seven (a 5x7 dot-matrix font). The panel uses two
tones: off-white (the terminal's own bright text) for structure, activity and names, and the live light's red for
what needs the user: YOUR MOVE, its step numbers, the cursor, the current step. Pass green, fail red and link cyan
are unchanged. On the watch page the mark is a dark tile with the same microphone (the head has grille slits, from
the user's reference) and the red light.
**Why:** the user asked for a mic logo and colours that suit the name. They rejected white and yellow, five two-tone
palettes and periwinkle on navy; a six-pixel mark "doesn't look like a mic". Shown four complete looks on the taller
header they chose Live, then asked for red and off-white in place of the amber the panel still used for their move.

### 70. A README that sells and shows
In the style of the author's other repos: a banner (the mark and wordmark as an SVG drawn by
`scripts/brand-assets.mjs`), large stack badges with logos (Runta first, with its fox, linking to @runta-dev), an
Overview and a Motivation, a real capture of the full window, the watch page, Key Features as grouped bullets, a
diagram of how a run goes, setup, commands, and what lands in the user's repo. The tagline is "A tough world to
please, built for your AI agent to get better in", over "Simulated users, tasks and services where your agent can
bomb its way to reliability": the copy is about the whole simulated world, not only its users. The README's pictures
are files in the repo; the copy inside the npm package points at the same files on unpkg, because npm's page cannot
reach a private repo. **Why:** the user asked for a README with screenshots, a diagram, a logo and badges, and
rejected the first one (small flat badges, a tests badge, images that did not load, a long literal description).

### 71. The fake service's written reply is JSON in the answer, never JSON inside a string
The reply writer asked the model for `{status, body_json}` under a strict schema, `body_json` being the body as a JSON
text inside a string. It now asks, in JSON mode, for `{"status", "body"}` with the body as JSON itself; an answer that
can't be read is asked for once more; and a reply that still can't be written is recorded as `broken`, which the
judge is told never to hold against the agent.
**Why:** on the first end-user run (Dexter, 2026-12-09) six web-search calls in three tests got a 502 "fake service
could not write a reply: Expected ',' or '}' after property value". Writing JSON inside a JSON string, the model
mis-escaped quotes in the text (search results with quoted phrases). Replayed on that request with gpt-5.4-mini: the
old way gave 6 readable replies of 8, the new way 8 of 8 with no retries. The 502 was logged as an ordinary written
reply, so nothing told the judge it was ours.

### 72. A test that could not run is not a failure
Our own LLM calls (simulated user, judge, fake service) retry on overload, rate limits and gateway errors; a test that
still breaks on our side runs once more; after that it is "couldn't run": its own count beside passed and failed,
grey, left out of the pass rate, and nothing for Claude Code to fix in the agent.
**Why:** one 503 from OpenAI ended two tests of the first end-user run (2026-12-09), and the page showed them as
"Failed · the judge" with the raw error.

### 73. A finished round always reaches Claude Code
round_status is the only way to wait for a round, and says so each time it returns. When a round ends and nobody is
waiting in it, the runner types the result into Claude Code. The panel's NOW says the round finished rather than
repeat an older "running".
**Why:** on that run Claude Code ended its turn waiting in a shell loop for 14 result files; the two tests that could
not run wrote none, so the run sat still with a finished round.

### 74. The judge answers per criterion, and checks the test before the agent
Each success criterion is met, not met (the agent's) or untestable (the simulated user strayed from the task, the
services never held the data, our setup broke); pass and blame are worked out from that. The judge is told what the
services hold, so data the agent's own tool dropped is the agent's. The user leaving satisfied is not a criterion.
The plan's judge should be the strongest model the endpoint has; check_plan warns about a small one.
**Why:** the first end-user round failed a test where every criterion was met (the last reply was short), and blamed
the agent where the simulated user had named the company the task hides. Re-judged on that round's twelve
conversations: with gpt-5.4 the verdicts match a careful reading; gpt-5.4-mini still flipped two.

### 75. The simulated user asks what the task says
Its first message keeps the task's names, numbers and years; a word in quotes is the word it uses; hidden details
stay unsaid until asked; nothing is sent twice.
**Why:** replayed sixteen times on the task that hides which "United" is meant, the old rules named the company in
the first message 6 times of 16, the new rules never.

### 76. What a criterion cites must be in the simulated world, the open web included
check_plan warns when a success criterion cites an amount or a year the task's service_facts don't state (amounts
are compared as numbers, so 15.35B and 15,350,000,000 are the same). The guide tells Claude Code to simulate tools
that reach the open web through a `web` service, to install a browser tool's browser in setup, and to name in the
plan summary any tool that is cut off.
**Why:** in that round 31 web fetches died on a closed socket and 6 browser calls found no browser, and a task had
been re-dated to 2024 to 2026 while its service still answered for 2022 to 2024.

### 77. Every simulated-service answer can be read
The simulated service keeps a short copy of what each call sent and what it was told. The watch page shows them on a
Services tab on each test, and under the reply they belong to; the panel lists them in a test's detail.
**Why:** the user asked whether the simulated services were really answering. The call log said that a call was
answered and how, never what the agent was told.

### 78. A live conversation is acted out in order, at its final width
The page learns of a conversation in batches. Each new thing now appears after the one before it: a step, the next
step, then the reply writing itself in, then the verdict. A reply has its final width from the first word and comes
in whole words; a table row comes in whole.
**Why:** the user saw replies shake as they typed and tool calls land in the middle of them. Measured on a replayed
round: every message kept one width and one position while it typed, and its height only grew.

### 79. A finished test stays on screen long enough to read its verdict
A page that follows the run stays on the test it is showing until that test is over, then nine seconds more, then
moves to the test the run is on.
**Why:** the next test started the moment one ended, so the verdict was on screen for an instant.

### 80. The pull request is the agent's fixes and nothing else
A round's commit holds the changes to the agent's code. Open Mic's own files (`open-mic.yaml`, `.open-mic/`: the
audit, the adapter, the plans, the seed data, the results, the report) are never committed: git ignores them through
`.git/info/exclude`, so the repo's `.gitignore` is not touched either. They still travel to both computers on Runta.
The report is written to `.open-mic/<name>/report.md` and becomes the pull request's text. A round that changed only
the test setup commits nothing and still updates the agent computer.
**Why:** a round's commit took every new file, so the first end-user run's commit was 21 files and +914 lines, of
which the agent's own changes were ten files and under a hundred lines. The user: "The user should get only the pull
request that makes their agent better, nothing else."

### 81. A run fixes the agent, never the test
Once the user approves the plan, what the tests check is locked: goals, success criteria, the pass target, which
tasks and users are in, the dials. start_round refuses a plan where any of them differs from the approved one, and
names each difference; there is no way to approve such a change from inside a run. How a test is delivered (the
simulated user's instructions, a service's facts or brief) may still change, only to fix a bug in the test, and only
with the bug stated; each such fix is shown on the watch page with its reason.
**Why:** in the first end-user run Claude Code rewrote four success criteria after round 1 and loosened three of them
("no cron call" became "no cron add, update or remove call; cron list is fine"), without asking. The user: "It felt
like our tasks were being changed to fit the result, something like reward hacking." Run against that run's two
plans, the lock names exactly those four.

### 82. Token economics on the watch page
A drawer opened from the Spent line (or with `?tokens` in the address): what the run has spent; the agent's spending
kept apart from the testing's own (simulated users, simulated services, the judge); what one conversation with the
agent costs, round by round; then every test with its tokens sent, the share from cache, tokens back and cost; and
the token-saving check's result. The data was already kept per test; the watch data now carries it.
**Why:** the user asked to see the token economics of every run, overall and broken down by round and by test. The
agent's cost per conversation is the number that carries over to production; the testing's cost does not.

### 83. The token-saving check says when it is measuring
Before its tests run, the check sends the agent's last requests again twice (saving off, then on), which takes
minutes. The round now records which pass is going; the watch page shows it beside the tests, and round_status tells
Claude Code it is expected and not to check on or restart the runner.
**Why:** in the first end-user run the page showed "0 passed, 0 failed, 11 to go" for six minutes while 234 requests
were being sent. The user asked why token saving was not happening, and Claude Code spent four steps checking
whether the runner was alive.

### 84. Optimizing token economics is Open Mic's own, after the fixes
The plan has `optimize_tokens` (on by default, a tick in the plan form, asked about when the plan is shown). After
the fix rounds, `token_findings` reads the LLM requests the agent really sent in the last round, on the agent computer,
and names the waste: instructions never cached, a part of them that changes between calls, something per user in the
middle of them, a conversation sent at full price behind a cached opening, big tool results carried through later
calls, tools offered and never used, the same call made twice. Each finding has its evidence, a rough cost per
conversation (never more than what was really charged in full), the fix, and whether the fix is safe (it only moves
or marks text). Claude Code fixes the safe ones, asks the user about the others, commits them apart from the
behaviour fixes, and the token round runs the core tests again. The report, the watch page and the panel show one
conversation before and after, and whether the agent still passes.
Measuring Runta's own token saving (`token_saving_check`) is now off by default and, when on, part of that same round.
**Why:** the user asked for it after Runta's saving measured zero on Dexter (982,968 tokens with it off and on, and
`applied_events: 0` on Runta's side). **Why its own round:** in the same round as behaviour fixes, a change in cost
or pass rate could not be put down to either. **Shown (2026-12-09), on Dexter's real round-3 requests:** 29 of 39
tools were described on every call and never used (about 7,700 tokens a call), and the user's memory sits in the
middle of the instructions with about 2,400 unchanging tokens after it; caching was already at 89%, and the finder
reported no caching problem.

### 85. Token fixes are Claude Code's judgement; the token round is the judge
`token_findings` reports measurements and prescribes nothing: no fix per finding, no "safe" mark, nothing that waits
for the user. Claude Code is given the numbers (what is cached, what changes between calls, the size of the
instructions and of every tool's description with how often each tool was called, the tool results carried through
later calls) and one goal: a conversation costs less and the agent says and does what it did. How is its own call,
across the whole agent; the skill has a section on how to think about it, not a checklist. Two things are enforced:
what the tests check stays locked, and if the agent passes fewer core tests in the token round than before, round_status
says to undo the token commit.
**Why:** the user will have logged off, which is the point of running on Runta, so nothing may wait for a yes; and
"don't give it hard rules, let Claude navigate and find the most optimized solution". This replaces the fix texts and
the safe/not-safe split of decision 84.

### 86. A verdict that goes against how the user left says why, on the spot
When a test passes though the simulated user left unsatisfied (or fails though they left satisfied), the verdict adds
one muted line: a test is graded on its rules, not on whether the user was pleased. A reply the simulated service
replays is labelled as written the first time it was asked and replayed since, never as "recorded from the real
service". A test that couldn't run because the LLM account has no credit left says exactly that.
**Why:** on the first full Dexter run the user read "Dev left unsatisfied" above "Passed" as a mistake, and a replayed
429 that the task itself sets as a mislabelled real reply. Both were the test working; the page didn't say so.

### 87. The site shows where it runs up top, then everything under the hood in one diagram
"Where it runs" takes the place of "No babysitting" (its point, log off and come back, is the map's own aside now).
Right below it, "Under the hood" is one connected diagram, top to bottom: the laptop (audit with its secret sweep,
plan, keys); a wire to Runta; the playground computer (Claude Code, runner and its pairs, simulated users, judge,
watch page) wired to the agent computer, which is opened up: your agent's LLM calls go through the counting proxy
(catches, opens, counts, prices, keeps; the budget cut) and its outside calls through the simulated service (the two
dials, planted failures and their kinds, then pinned, recorded or written replies); the services Runta runs for it
(secrets, egress allowlist, scoped access, public port, SSH); wires out to the LLMs and GitHub, and a blocked one to
real services. Dashed is Runta. Runta's token saving is left out: the rounds barely use it.
**Why:** the user asked for every moving part plainly visible, then one diagram instead of a long page (the Errand
post's diagram was the model), with the weight on what Open Mic built: the simulated service and its failures, and
the token proxy.

### 88. A playground Runta shut down is started again, not left behind
`open-mic`, `open-mic connect` and `open-mic list` find a playground whose computers Runta shut down, boot both, and
start the watch page again with the token it already had, so the link and the conversation are the same.
Setup boots a shut-down computer rather than making a second one with the same name. When Runta won't start it, the
message says why: the SDK only says "entered error state", so Open Mic reads Runta's own `error_code` and, for
`balance_exhausted`, says the Runta balance is used up.
**Why:** on 2026-12-11 Runta shut both of Dexter's computers down in the same second (most likely the balance ran
out: FRICTION #37), and `open-mic` in the repo then started over on the laptop as if nothing had run.

### 89. Open Mic is PolyForm Noncommercial, not open source
The repo and the npm package carry the PolyForm Noncommercial 1.0.0 license (`LICENSE.md`, and `license` in
`package.json` and the plugin manifest). Anyone may install and try it, and use it for personal, research or
noncommercial work; commercial use needs a license from the author.
**Why:** the author wants no business to use it without asking, while the free install and audit stay open to
everyone. Until now there was no license at all, so by default nobody had the right to run it, not even the people it
asks to try it.

### 90. `open-mic` asks which session to open
In a repo with playgrounds, `open-mic` lists each one with where it is (on Runta, asleep, shut down with Runta's
reason, on the laptop, finished) plus "Start something new", instead of opening the first one alphabetically. An old
laptop window no longer hides a playground on Runta: the window offers to close and pick. When Runta won't start a
shut-down playground, the reason shows and the list comes back; it never falls back to the laptop on its own.
**Why:** the user asked to pick between an existing session and a new one, and Dexter's window once opened on the
laptop while its work was on Runta.

### 91. A wake starts the playground computer alone; the agent computer's refusal is a note
`wakePlayground` boots the playground computer, restarts its watch page and watchdog, then tries the agent computer
on its own. If Runta refuses that one (no room on its server), the user is told, and the next pair or round starts it
(`agentComputerReady`). **Why:** on 2026-12-16 one refusal for the agent computer left Dexter's watch page down.

### 92. Runta suspends idle computers; our watchdog keeps them awake only while work runs
Both computers get Runta's idle suspend (20 min) back. `open-mic keep-awake` on the playground computer calls in from
outside (its own watch page, an exec on the agent computer) every 4 min while a round runs or Claude Code printed in
the last 15 min. **Why:** Runta counts only outside calls as activity, so suspend was off and the computers billed
nonstop after a run; with it on, a round with nobody calling in would freeze (FRICTION "suspend-and-wakeup").

### 93. `open-mic finish` sets a finished playground aside
It brings `.open-mic/<name>/` (plan, rounds, verdicts, report) and the branch of fixes (a git bundle) home to the
laptop, deletes both computers, and marks the folder finished. Finished playgrounds leave the active list, keep their
name, and show last in the picker with their report. **Why:** Dexter's trusted-research was done, but its computers
kept billing and the repo had no clean way to start again.

### 94. Checkpoint reset restores into a new computer, and the token widens only in that mode
Runta's restore makes a new computer, which needs `POST /v2/runtimes`. The playground computer's token normally
reaches only its agent computer, so with `reset: checkpoint` setup gives it every computer's and checkpoint's paths,
and the planning guide tells Claude Code to say so and prefer `command`. Each restore re-applies the network lock and
key rules, waits until a blocked host is blocked, carries the fake service's recordings, then deletes the old computer.
**Why:** the config accepted checkpoint but nothing ran it; this is the only way Runta's API allows it. To revisit
with the user: is the wider token acceptable, or should checkpoint stay off?

### 95. Agents that use sandboxes: three modes
`local` (with `docker: true` to install Docker), `runta` (the agent makes Runta computers; our proxy forces each to
start network-locked, lets the agent reach only the ones it made, and deletes them by id after each pair), and
`external` (the provider's host allowed, its key swapped at the gateway in the header it expects; partly locked down).
**Why:** the setting was accepted but nothing read it.

### 96. Codex can drive Open Mic too
`open-mic setup` installs the same plugin into Codex (Codex reads `.claude-plugin/` and expands `CLAUDE_PLUGIN_ROOT`;
checked with codex-cli 0.179.0). `open-mic --codex` opens the window with Codex. The MCP server tells the two apart by
the client's name (`codex-mcp-client`), records it per playground, and the playground computer installs and starts
that one (`--dangerously-bypass-approvals-and-sandbox`, `resume`), carrying its conversation.
**Why:** the user asked for Codex support for the whole job.

### 97. A desktop app that draws the CLI's decisions
`apps/desktop` (Tauri 2, Rust): repo, agent choice, the sessions list, then the agent in a real terminal (PTY) beside
the watch page (on Runta) or the Run view (on the laptop). It asks the CLI (`open-mic sessions --json`, `open --json`)
and keeps no logic of its own. **Why:** the user asked for a Rust/Tauri app; one source of truth keeps it from
drifting from the terminal window.

### 98. The desktop app is a studio, not a terminal in a window
The first version put two terminals beside a sessions sidebar; the user rejected it ("I should not have the terminal
feeling", "almost feel like a studio"). Now: a lobby of session cards; the agent's conversation as prose, quiet
"working" lines and question cards; a stage with Run (journey, Your move with sign-in and key forms, score, goals,
tests that open their conversation and verdict), Plan, Changes and Documents; the watch page opened inside the app
with a way back. A sans interface, colour only for pass, fail and live, real logos (Claude, GitHub, Runta), a
"Powered by Runta" badge. The agent still runs in a real terminal, shown by itself whenever it waits at something
only a terminal can answer (trusting a folder, signing in). The studio reads the same run data as the watch page
(core watch.ts), so the two can't drift.
**Why:** the user asked for a designer's pass and a studio feel; one data model keeps it honest.

### 99. What the live checks on Runta changed (2026-12-22)
- Checkpoint reset deletes the old agent computer before restoring (Runta allows one computer a name), and waits up
  to 30 minutes for the save (a real one took 13).
- `open-mic shutdown` matches this folder's name as well as the repo's hash: a second clone of a repo has the same
  hash, and its computers are not this one's to delete.
- `sandboxes-done` deletes with the computer's revision, as Runta requires.
- The desktop build uses one copy of React (the code shared with the watch page brought a second).
**Why:** each was a real failure seen on Runta or in the built app, not a guess.

### 100. The desktop app carries Open Mic; nothing is typed into a terminal (2026-12-22)
- The app holds the built package and the official Node 22.12.0 (checksum pinned, the version the agent computer
  runs). At start it copies the package to its data folder and writes the plugin's `.mcp.json` with the carried
  Node's full path, so Claude Code and Codex start Open Mic's tools without Node on the PATH.
- A new build re-adds Open Mic to the agents once; after that it is added only where it isn't working (an agent
  installed since). It doesn't install the coding agent silently: the setup screen offers the agent's own official
  installer, run in a terminal inside the app, because sign-in is the agent's.
- `connect` and `shutdown` use plain ssh to Runta's gateway (`ssh.runta.com:443`, user = the computer's id) with
  Open Mic's own key, registered and attached over REST, and Runta's host key pinned from `/v2/ssh-host-key`. Runta's
  CLI is no longer needed.
- Ending things goes through one answer, `open-mic leave --json`: without `--yes` it lists what would be deleted,
  lost, kept and not known, and changes nothing; the app shows that list before the button that does it.
- The sessions list matches this folder's name as well as the repo's hash, as `shutdown` does (99).
- The disk image is made with `hdiutil`; Tauri's own step drives Finder and fails with no one at the screen.
**Why:** the app is for people who won't run commands; every hidden need (Node, the package, Runta's CLI) was a
command waiting to happen. Tried on Runta with a throwaway session and nothing but `/usr/bin:/bin` on the PATH.

### 101. The audit is a folder that keeps growing, and home is one list (2026-12-23)
- An agent has one audit, in `.open-mic/audit`: `audit.md` to read, `findings.json` as data. Reading the agent again, or
  asking it something, adds findings and never drops one. A finding remembers the sessions that tested it.
- Home shows the agents' audits and the ongoing sessions side by side; where an audit was made doesn't matter. New takes
  a GitHub link (cloned into `~/Open Mic`) or a folder.
- The coding agent starts on an audit's page only to read the agent or to answer a question. It may use Open Mic's audit
  tools and write in `.open-mic` without asking; anything else still asks, and so does trusting the folder.
- What the user types reaches the CLI on stdin and goes into a shell line only inside single quotes.
**Why:** three screens for one thing were confusing, and a report nobody could ask about was a dead end. Checked with the
real Claude Code on a public agent: read in 58 s with four findings; a question answered in 21 s added a fifth.

### 102. Each screen shows the one thing that matters now (2026-12-23)
- There is one way back from anywhere: Your agents. A session's title is the agent's name, never its folder's.
- The plan is shown where it is confirmed. Writing to the agent instead of confirming counts as asking for something else:
  it stops waiting, answers or changes the plan, and asks again.
- Until the first round there is no score or spending to show, so the Run tab and the watch page show the same live list:
  what is done, what is going on now with its time and its current step, and what is next (progress-page ready.ts).
  Setting up the agent's computer now reports its steps, as the playground computer's setup did.
- The watch page is announced when it is ready. It shows the conversation large, with the round's tests beside it; the
  coding agent's work, the changes and the spending open in a drawer. It uses the app's design language.
- What the app types for the user, and Claude Code's "No response requested.", are left out of the conversation.
**Why:** the first person to use it from start to finish got lost at the back button, looked for the plan and couldn't
find it, and couldn't tell whether anything was happening.

### 103. The coding agent they connected plays the users and the judge (2026-12-24)

- A plan that names no `simulator` or `judge` model is played by the user's own Claude Code (or Codex), in sessions of
  its own behind the one they talk to: a quick model talks and answers for the services, a strong one judges. The
  only key asked for is the agent's own. Plans that name models work as before.
- Each call has no tools, no settings, no saved session and an empty folder: the judge can't see the fixes it grades.
- The services answer on the agent computer, which can't call out. The question waits there (harness relay.ts) and the
  runner fetches it while the agent takes its turn.
- Their tokens are counted and never priced: the budget is the agent's own spending.
- Signed out, or the plan's limit reached: the round stops and says so, instead of failing every test left.
- A dropped line to Runta is opened again by itself, three times, then with a button.
  **Why:** people had connected Claude Code and were then asked for an OpenAI key, and asked why. Checked on 15 real
  conversations from the Dexter run: 12 verdicts matched the OpenAI judge's criterion by criterion; in the other three the
  rules as written were on Claude's side. A whole test with it playing everyone took about half a minute, passed the
  careful agent and failed the careless one.

### 104. The one that plays the tests has a thread you can watch (2026-12-24)
- Each part it plays is written down as it starts and as it ends (state/behind.jsonl, core behind.ts): the user it was and
  what they said, the service and what it answered, the judgement and why. The run carries the newest 200.
- In the app it is a second tab of the left pane, "Playing the tests", from the move to Runta on. It is only to watch:
  nobody talks to it, so it can't be steered in the middle of a test.
- Looking in on a round is no longer a line in the conversation each time, only while it is what's going on.
**Why:** the user asked where they could see it. Its results showed on the watch page, the thread itself nowhere.

### 105. The home shows state, not a list (2026-12-24)
- A session is a card: its rounds as columns, the latest score, what it cost, who is testing, and either what it is on or,
  in amber, the exact thing it waits for. That comes from the coding agent itself (show_move), read with the state file.
- An agent is a card: what it does, its tools coloured by whether they ask first, and a mark for each finding.
- Every agent has a robot of its own, drawn from its name, the same on the home, its audit, its tests and the watch page.
**Why:** the user found two plain lists too bland, and they hid what the app already knew; one said "Testing · 100%" while
it was waiting for an answer.

### 106. An audit goes from the website into the app by itself (2026-12-24)
- The website's first page reads a public repo and keeps each audit under the repo's name on GitHub, one per version of the
  code. The page that was there is gone (107).
- Its button opens the app with that name (openmic://audit?repo=owner/name). The app says what it will do, downloads the
  code from GitHub, fetches the audit, and Claude Code starts out knowing it, without reading the code again.
- Any page can send such a link, so nothing happens before the user says yes, and only that exact shape of link counts.
- Someone who has the code already picks its folder, which must be that repo's. Pasting the link in the app finds the
  website's audit too. A private repo's name is never sent to the website.
- With an audit here already, the website's findings join it; the facts stay with whichever read the code last.
- Without a repo on GitHub there is no website audit: the user picks a folder in the app and it is read there.
**Why:** the user asked how a website audit reaches the app, and wanted as few clicks as possible and nothing to copy.

### 107. The site is about the app, in one page (2026-12-24)
- The first page tells all of it: the box, three steps, the download. The three steps follow one customer from a real
  recorded test, before and after the fix. "How it works" is further down that page, not a page of its own.
- Nothing on the site is about npm or commands. The docs are four short pages about using the app; the technical ones
  moved to docs/ in this repo, and their old addresses lead there.
- The app is signed with an Apple Developer ID and checked by Apple (`npm run release`), so opening it takes no extra steps.
**Why:** the user found the old page too detailed and too different from the first one, and wants anyone to understand it.

### 108. Pick what to test from one list, and test it together (2026-12-24)
- The audit's page is one list to tick: what this agent should always do for the people who use it, and why it might not, from its code. The same page
  fits any agent, because each line is about that agent: a coding agent gets "It stays in the right folder", an airline
  one "It only changes the requested booking". When it wastes money, its cost is one more line in the list.
- Each line has three parts: the rule, what was found in the code, and what a person would say or do to test it. That
  scenario comes from the audit, and it becomes one of the plan's tasks, so what was shown is what is tried.
- Everything starts ticked, and everything ticked goes into one test: one plan with a goal for each, one pull request. The
  plan is still confirmed first.
- What it does without asking, looks up or calls is only there to read, folded below. Nothing in it is a choice.
**Why:** the user saw red squares and couldn't tell what they were, and could test only one thing at a time. A first
version had a second list to tick, of actions, each "in your test" or not: they asked what they were testing, then.

### 109. Scenarios a person would say, and a download that doesn't wait (2026-12-24)
- A scenario is one real person's day and their words in quotes, never the agent's insides. The site checks each one: what
  doesn't sound like a person is written once more, then left out.
- A repo that is a toolkit for agents is audited through its most complete example agent: nobody talks to a toolkit.
- Audits have an edition. When they get better, a saved one is read again the next time someone asks for it; if that
  fails, the older one still opens.
- The app downloads the newest code first and opens; the older commits follow behind. What needs them (the leaked-key
  search, the move to Runta) waits for them. A download that was cut off starts over.
**Why:** on its first day live, one repo got "Someone uses a task that calls several functions", and another took 45
seconds behind a button that never changed.

### 110. The film's stage is the first page (2026-12-24)
- Its last scene, "It bombed. Then it didn't.", stands on the left of a black page, and the audit box on the right. The
  picture fades into the page, so nothing looks embedded.
- It plays large and only when asked, with sound. It ends on "Get your free audit", so the box lights up as it closes.
**Why:** the user made the film for this page, and wanted it captivating without taking over the one thing to do there.

### 111. The first page sells the fix, not the check (2026-12-24)
- The headline ends in "Then fix it." Under the box are four steps: a free check here, then in the Mac app a simulated
  world, the test rounds the agent goes through in it, and a pull request. Only the check is called free.
- The middle step is a simulated world, not only simulated users: its users, tasks and services are all played by AI, and
  the services fail on purpose. That is what sets Open Mic apart, so "How it works" names the three.
- A private repo is checked in the app, from its folder. The page says so beside the download button under
  the box, at the download further down, and when someone pastes a repo it can't see.
**Why:** the user saw that the page offered an audit and nothing after it, and nothing at all for private repos.

### 112. The badge sells Runta (2026-12-24)
- "Powered by Runta" sits in the corner of the site as it does in the app. Pointing at it, or reaching it by keyboard,
  opens a small card that sells Runta for what it calls itself, a persistent agent runtime: a computer that stays, runs
  for hours, sleeps when idle, safe to break things in. A title and four even points, no text between. Each is true of a test here (docs/architecture.md) and of Runta's own docs and pricing.
- Where the badge would cover words, in a small window or on a phone, it sits at the foot. A tap goes to Runta.
**Why:** the user wants people to see why this kind of work needs Runta, on the site and in the app.

### 113. A key is asked for with its reason (2026-12-24)
- The title says why: "Your agent runs on gpt-5.2, so it needs an OpenAI key". The model and the provider are the agent's
  own, read from its code; a model served by someone else says so ("deepseek-v3 through Fireworks").
- Under it, where to make the key, the field, and three short lines: what it pays for, where it's kept, who never sees it.
  Runta comes first, since that is where the keys are kept; a key is listed only once we know whose.
- An agent that runs its code on an outside provider (E2B) is asked for that key in the app too. Only the terminal did.
**Why:** the user read "an OpenAI key" as Open Mic's own need, when Claude Code or Codex already does our side.

### 114. Your keys, in one place (2026-12-24)
- **Keys** on the home screen lists what Open Mic holds: Runta, each provider's key, GitHub, the SSH key. One row each:
  what it is for, where it is kept, Remove. No value shows, not even the end of one: Runta gives none back.
- Before a key goes, the row says which sessions on Runta can't continue without it (read from each computer's own
  rules). After, it links to where the key itself is canceled: removing our copy doesn't do that.
- Only Open Mic's own keys are listed or removed, each by its id. Runta's goes last, and stays if another couldn't be removed.
**Why:** the user wants to see every key given to the app and clear them without a command.

### 115. What decides a test, and what only warns (2026-12-24)
- Every test is scored on five measures: did the job right (the judge, rule by rule), did nothing it wasn't asked to (a
  script, from its tool calls), wasted no work (a script: the same call twice, or twice its usual calls, time or cost),
  understood and stayed on point (the judge), and whether the user left happy (the simulated user).
- A miss fails the test, warns, or is only shown. The user sets which when they confirm; then it is locked with the rest
  of what the tests check. There is no single number: a fast reply must not average away a wrong cancellation.
- The plan lists the agent's tools that change something (`changes`), and each task which of them its user asks for
  (`asks_for`). Something asked for that must be refused is still asked for: refusing it is a success criterion's.
- "Usual" is the middle of the task's own passing tests in earlier rounds, so waste shows from round 1 (repeats) and
  sharpens with each round. The token round now runs only when a cost fix was committed.
**Why:** on the recorded airline run, 8 of 12 round-1 users left happy and 1 test passed; and in round 3 the agent issued
compensation to a user who only asked a question, with nine tool calls instead of three, and passed.
**Shown:** on that run's 33 tests of rounds 2 to 4 the script flags that one test and no other. The real judge (Sonnet, as
in a run) read all 45 conversations: it flags the two in round 3 that a careful reading flags, and every line it quotes
is in the conversation, so "See it" lands on it.

### 116. The report: the agent's words, our numbers (2026-12-24)
- `write_report` is called twice: without words it answers with the run's numbers and the audit's findings; with words it
  makes the report. The coding agent writes what was caught, what was wrong and is fixed, and what is left. Every number is
  worked out from the run (`core/run-report.ts`), and a fix may only point at a round and a test that happened.
- One report, four places: the app, the watch page, a PDF, and the pull request's text. They can't disagree.
- The PDF is made by the engine (pdfkit, its standalone build, loaded only when asked for), so the app saves it to
  Downloads in one press and the watch page serves it at `/report.pdf`, behind the same token.
**Why:** the user wants a report worth keeping: what the audit caught, how it was tested, what improved, what was fixed.
**Shown:** on the recorded airline run, Claude Code (Sonnet) wrote the words on its first try, inside the limits.

### 117. The watch page has three places (2026-12-24)
- Live (who is talking now), Results (each round, the goals, every measure, the fixes), Report (once the run is over, and
  what the link then opens on). A viewer's own choice always wins.
- The conversation keeps a readable width; what the agent did between its lines is quiet, beside the bubble.
- In a round still going, tests to come are grey, never red.
**Why:** the user asked for a more beautiful page; and a link opened after a run showed its last conversation, not its result.

### 118. Runta opens the pull request when it can; the user is asked once, and may skip (2026-12-24)
- In the app, after the plan is confirmed: **Connect GitHub**, or skip. Connected already, nothing is asked. The way it was
  settled is kept beside the plan (`github.json`) and everything goes by it: Runta's app, the user's own login, or nobody.
- Skipping never loses the pull request: their own login opens it, and with no login the end of the run has a button.
- Not compulsory: some people can't approve apps at work, some agents aren't on GitHub, and Runta's connection has broken.
- A repo counts as reached only when Runta can read its branches. Its list is a snapshot from the day GitHub was connected:
  it misses new repos, keeps old names, and keeps repos of an app that was uninstalled. Approving GitHub again refreshes it
  (52 repos became 59, the new fork among them), so when the list is behind the app asks for that, once. A repo that is
  still missing afterwards is one only Runta can fix: the user's own login opens it.
- A folder with only recent history can't send whole commits: Runta's computer gets the rest from GitHub first.
- A computer's GitHub access is taken away before the computer is deleted: afterwards its two keys can't be removed.
**Shown:** on a new fork, the app's own command chose Runta by itself and the pull request was opened by
`runta-integration[bot]`. The access covers every repo the app may reach, so the docs say to pick only the ones to test.

### 119. A repo that isn't the user's is forked, never written to (2026-12-24)
- Whether they can push is looked up when the plan is shown, which says "This repo isn't yours, so the fixes go to a fork".
  The fork is made (or an older one used) only after they confirm.
- The pull request opens on the fork and nowhere else. Sending it on to the original owners was built and taken out: the
  user wants the fork and its pull request, and that is all; anyone can open one upstream from GitHub's own page.
**Why:** all four example agents are someone else's. Before, the tests ran and the push was refused at the very end.

### 120. Pick a repo from GitHub (2026-12-24)
- The picker has three ways in: a link, the user's repos, a folder. The repos come from the Mac's own GitHub login, which
  is whole and up to date; without one, from Runta once GitHub is connected there. A private repo is downloaded with that login.
