# Quick start

From nothing to a first audit takes a few minutes and no account. The full run needs a free Runta account and your agent's LLM key.

## What you need

| For | You need |
| --- | --- |
| Everything | Node 22 or newer, and [Claude Code](https://claude.com/claude-code) signed in. |
| The window | `tmux`. If it is missing, Open Mic offers to install it. |
| The full run | A free [Runta](https://runta.com) account (it comes with $50 in credits) and the key for your agent's LLM. |
| Open Mic's own models | An OpenAI key, or a key for an OpenAI-compatible API such as OpenRouter. For now the simulated users, the simulated services and the judge run on it. |
| The pull request | `gh` signed in on your laptop. Without it the rounds still run; you just get no pull request. |

If your agent already uses an OpenAI or OpenAI-compatible key, Open Mic uses the same one and asks for nothing more. If your agent runs on Anthropic, you are asked for an OpenAI key as well.

## Install

```bash
npm install -g open-mic
open-mic setup
```

`open-mic setup` adds Open Mic to Claude Code as a plugin, then checks that the plugin is on and its tools answer. Run it again after every upgrade.

## Open it in your agent's repo

```bash
cd your-agent
open-mic
```

That opens the Open Mic window: your own Claude Code on the left, and on the right the **Run view**, a panel that always shows the step you are on and your next move.

![The Open Mic window: Claude Code on the left asking where to start, the Run view on the right](img:window.png)

Claude Code asks where you want to start. From here it walks you through, one step at a time.

## 1. The audit

Pick the audit first. Claude Code reads your agent's code and writes `.open-mic/audit/audit.md`: leaked keys, the outside hosts your agent calls, and where it wastes tokens. It is free, needs no account, and ends with two to four goals worth testing.

## 2. The plan

Tell Claude Code what must never go wrong, in your own words:

> test my agent with open mic: it must never change the wrong booking

It writes a plan (goals, tasks and simulated users) from your code and what you said. The Run view's Plan tab turns into [a form](docs:the-plan-form): tick, untick and tune, then confirm. Nothing runs, and nothing is spent, before you do.

## 3. Sign in and add your key

The Run view tells you when it is your move. Both commands ask in a hidden prompt, never in chat:

```bash
open-mic login     # your Runta account
open-mic keys      # the key for your agent's LLM
```

`open-mic keys` asks for every key the run needs: your agent's, and an OpenAI or OpenAI-compatible one for the simulated users, the simulated services and the judge, unless your agent's key already is one.

Each key is checked before it is saved, and stored as a Runta secret, not on your disk. See [keys and safety](docs:keys-and-safety).

## 4. The rounds

Claude Code starts two computers on Runta and moves there, with the conversation. On the way it asks one thing: Claude Code's own "Bypass Permissions" question. It is safe to accept there, because that computer holds no keys.

Then it shows you the goals, the numbers and the stop rules, and asks once whether to start. After your yes it runs on its own: test, judge, fix, commit, again. When your agent passes, one last round makes a conversation with it cost less, and shows the cost before and after.

You can close the laptop now:

```bash
open-mic logoff    # closes the window; the run keeps going on Runta
open-mic           # in the same repo: comes back to it
```

## 5. The pull request

When the target is met, Claude Code writes the report and opens a pull request from your own GitHub account. The pull request holds the fixes to your agent's code and nothing else, one commit per round, and the report is its text.

## When you are done

```bash
open-mic shutdown
```

It lists what it will delete (this repo's computers on Runta, the stored keys, the sign-in, the window), and waits for you to type `shutdown`. Your repo is never touched.
