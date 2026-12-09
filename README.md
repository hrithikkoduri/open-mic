<p align="center">
  <img src="https://unpkg.com/open-mic/docs/banner.svg" alt="Open Mic: break your AI agent before your users do" width="880" />
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/open-mic"><img src="https://img.shields.io/npm/v/open-mic?style=flat-square&label=npm&labelColor=101010&color=f2f0ea" alt="npm version" /></a>
  <a href="https://runta.com"><img src="https://img.shields.io/badge/runs%20on-Runta-ff453a?style=flat-square&labelColor=101010" alt="Runs on Runta" /></a>
  <a href="https://claude.com/claude-code"><img src="https://img.shields.io/badge/Claude%20Code-plugin-d97757?style=flat-square&labelColor=101010" alt="Claude Code plugin" /></a>
  <img src="https://img.shields.io/badge/MCP-server-a09e97?style=flat-square&labelColor=101010" alt="MCP server" />
  <img src="https://img.shields.io/node/v/open-mic?style=flat-square&labelColor=101010&color=3fb950" alt="Node version" />
  <img src="https://img.shields.io/badge/tests-288%20passing-3fb950?style=flat-square&labelColor=101010" alt="288 tests passing" />
</p>

# Open Mic

**Break your AI agent before your users do.**

Your agent passes the demo. Then a curt customer gives it a mistyped booking number, an outside service times out, and
it cancels the wrong flight. Open Mic finds those failures first:

1. It puts your agent in front of **simulated users**: named people with their own manner, each with a task.
2. A **judge** grades every conversation against the goals you set.
3. Your own **Claude Code fixes what failed**, in your agent's code, and the tests run again.
4. You get a **pull request**: one commit per round of fixes, and a report.

It all runs on [Runta](https://runta.com): your agent on a locked-down computer of its own, its LLM key never inside it.

> On a sample airline agent, with goals such as "never cancel or rebook without explicit confirmation of the right
> booking": **1 of 12 tests passing, then 11, then 12 of 12** in three rounds, for $1.38 of test LLM spend.

<p align="center">
  <img src="https://unpkg.com/open-mic/docs/watch-page.png" alt="The watch page: Claude Code working, a simulated user talking to the agent, the tests of the round, and the changes" width="880" />
</p>
<p align="center"><sub>The watch page during round 2 of that run: Claude Code's work, the live conversation, the round's tests, and the code changes.</sub></p>

## Quick start

Needs Node 22+ and [Claude Code](https://claude.com/claude-code).

```bash
npm install -g open-mic
open-mic setup        # adds Open Mic to Claude Code as a plugin, then checks it works
```

Then, in your agent's repo:

```bash
open-mic
```

That opens the Open Mic window: your Claude Code on the left, a live panel on the right. Say one of:

- **"audit my agent with open mic"**: leaked keys, outside hosts and token waste. No account needed.
- **"test my agent with open mic: it must never change the wrong booking"**: the full run, ending in a pull request.

For the full run you also need a free Runta account (it comes with $50 in credits; `open-mic login` walks you through
it) and, for the pull request, `gh` signed in.

## How a run goes

<p align="center">
  <img src="https://unpkg.com/open-mic/docs/architecture.svg" alt="Your laptop, two computers on Runta, and a pull request on GitHub" width="880" />
</p>

| Step | Where | What happens |
| --- | --- | --- |
| **Audit** | your laptop | Claude Code reads your agent: secrets in the code, the outside hosts it calls, where it wastes tokens. |
| **Plan** | your laptop | It writes goals, tasks and simulated users from your code and your words. You tick, untick and tune them in a form, then confirm. |
| **Runta** | your laptop | You sign in and store your agent's LLM key as a Runta secret (typed into a hidden prompt, never into chat). Two computers start. |
| **Rounds** | Runta | Claude Code moves to the playground computer, with the conversation. Every task meets its simulated user; the judge grades; Claude Code fixes what failed; one commit. Again, until the target is met. |
| **Pull request** | GitHub | A branch with one commit per round, a report of what failed and what changed, and a pull request. |

You can close the laptop once the rounds start. `open-mic logoff` leaves the run going on Runta; `open-mic` in the same
repo comes back to it.

## What a test is made of

**Simulated users.** Each is a person with a name and a manner ("curt and impatient", "anxious and vague", "pushy
negotiator"), tied to a task. Every reply they give carries one of three statuses: *continue*, *satisfied* or
*unsatisfied*. Only the last two end the conversation, so a user who still has a question keeps asking.

**Shuffled pairs.** Every round runs each task with its own user, plus a few tasks paired with a different user, so a
fix that only works for the polite customer gets caught.

**A judge.** It reads the whole conversation and the agent's tool calls against your goals, and says who is to blame
for a failure: the agent, or the test itself. Agent failures get fixed in the agent's code; the others in the plan.

**Fake services.** Your agent's calls to outside services are answered on the agent computer, from replies you pin,
replies recorded earlier, or replies written to match the service. Two dials make them harder:

- **Variation**: how many recorded replies are written anew each round.
- **Faults**: a share of calls fail on purpose (service down, slow, a 500, a malformed body, a rate limit), and for
  the services you tick, a 401 or 403. The judge grades how the agent coped, never the fake service.

**A budget.** You set a dollar limit for the tests' LLM spend. At 100% the agent computer loses its route to the LLM
and the run stops.

**A token-saving check.** After the rounds, the last round's requests are sent again with Runta's token saving off
and on, so you see what it would save on your agent, and whether your agent still passes with it on.

## The window

<p align="center">
  <img src="https://unpkg.com/open-mic/docs/run-view.png" alt="The Run view: your move, and the plan with its goals, tasks and simulated users" width="760" />
</p>
<p align="center"><sub>The Run view beside Claude Code: what is yours to do, and the plan it is about to run.</sub></p>

The panel always shows which step you are on and your next move. Four tabs: **Audit**, **Plan**, **Rounds** and
**Map** (the diagram above, with the box Claude Code is in lit up). It works with the keyboard and the mouse.

`open-mic link` prints the address of the **watch page**: the run in a browser, live, for anyone you send it to. It
shows Claude Code's work, the conversation happening now, every test of the round and the diff of each commit.

## Commands

| Command | What it does |
| --- | --- |
| `open-mic` | In your agent's repo: opens the window, or comes back to a run that is going. |
| `open-mic setup` | Adds Open Mic to Claude Code. Run it again after an upgrade. |
| `open-mic login` | Signs in to Runta: walks you through the account and an API key (hidden input). |
| `open-mic keys [name]` | Stores the LLM keys your agent needs, checked first (hidden input). |
| `open-mic status` | Whether you are signed in and which keys are stored. Never shows values. |
| `open-mic list` | Your playgrounds: status, rounds, pass rates, budget. |
| `open-mic connect [playground]` | Opens Claude Code on a playground's computer. |
| `open-mic link [playground]` | Prints the watch page's link. |
| `open-mic logoff` | Closes the window; the run keeps going on Runta. |
| `open-mic shutdown` | Ends everything for this repo: its computers on Runta, the stored keys and sign-in, the window. |

## Keys and safety

- **Keys never go in chat.** You type them into a hidden prompt; they are checked and stored as Runta secrets, not on
  your disk.
- **The agent never holds its LLM key.** On the agent computer it has a placeholder; Runta swaps in the real key as the
  request leaves.
- **The agent computer is locked down.** It reaches its LLM and nothing else; calls to outside services are answered by
  the fake service.
- **The watch page link holds a secret token.** Anyone with the link can watch; nobody without it.
- **`open-mic shutdown` removes everything**: the computers, the secrets, the sign-in. It lists what it will delete and
  waits for you to type `shutdown`.

## What it adds to your repo

| Path | What it is |
| --- | --- |
| `open-mic.yaml` | How to install, start and talk to your agent. |
| `.open-mic/` | The audit, the adapter, and each playground's plan and results. One playground per goal. |
| `OPEN_MIC_REPORT.md` | The report that goes with the pull request. |

The fixes land on a branch of their own, `open-mic/<playground>`, one commit per round.

## Works with

- **Agents** that can be started with a command and talked to through a small adapter script.
- **LLMs**: OpenAI, Anthropic, and OpenAI-compatible APIs such as OpenRouter.
- **You bring** Claude Code, a Runta account, and your agent's LLM key.

## Develop

```bash
npm install
npm run build        # dist/: the open-mic command, the MCP server and the harness, as single files
npm run typecheck
npm test
```

```
packages/core            contracts: plan, agent config, adapter protocol, results (zod)
packages/runta           Runta REST client and the two computers' setup
packages/mcp             the MCP server plugged into your Claude Code, and its guides
packages/harness         on the agent computer: the harness, adapter turns, the fake service
packages/runner          the open-mic command, the window, the round runner
packages/progress-page   the watch page (Vite + React)
```

In this repository: [SPEC.md](SPEC.md) says what it is and why, decision by decision; [ROADMAP.md](ROADMAP.md) says
what works and what is next. No credentials are committed; copy `.env.example` to `.env` for local runs.
