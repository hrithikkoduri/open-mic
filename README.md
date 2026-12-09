# Open Mic

Test your AI agent against simulated users on Runta. Your own Claude Code
reasons; this repo's MCP server and runner enforce the rules. You end up
with a PR: one commit per round of fixes.

- [SPEC.md](SPEC.md): what it is, how it works, the decisions behind it
- [ROADMAP.md](ROADMAP.md): milestones, in order
- [FRICTION.md](FRICTION.md): what we found trying Runta, each item verified

## Layout

```
packages/core      contracts: plan, agent config, adapter protocol, results (zod)
packages/runta     Runta REST client for what the SDK doesn't wrap
packages/mcp       MCP server plugged into the user's Claude Code
packages/harness   on the agent computer: harness, adapter turns, fake service
packages/runner    `openmic` CLI and the round runner
packages/progress-page   the live progress page (Vite + React)
```

## Install

Needs Node 22+ and [Claude Code](https://claude.com/claude-code).

```bash
npm install -g @hrithikkoduri/openmic
openmic setup            # adds Open Mic to Claude Code as a plugin, then checks it works
```

Then run `openmic` in your agent's repo. It opens the Open Mic window: your Claude Code on the left and, on the
right, a panel that always shows which step you're on and your next move (it needs tmux, and offers to install it).
Or open Claude Code in your agent's repo yourself. Either way, say:

- **"audit my agent with open mic"**: secrets, outside hosts and token waste, no account needed
- **"test my agent with open mic"**: tests it against simulated users on Runta and opens a PR with the fixes.
  It asks you to run `openmic login` (it walks you through a free Runta account and an API key), and later `openmic keys` in the
  repo: it asks for the key your agent's LLM needs (OpenAI, Anthropic, or any OpenAI-compatible API such as OpenRouter
  or Parasail), checks it and the model, and stores it as a Runta secret, never on your disk.

`openmic status` shows whether Claude Code has Open Mic, whether you're signed in to Runta, and which keys are stored (never their values).

## Develop

```bash
npm install
npm run build        # dist/: the openmic command, the MCP server and the harness, as single files
npm run typecheck
npm test
npm run mcp          # the MCP server from source, on stdio
npm run progress-page   # progress page dev server
```

Credentials: none are committed. Copy `.env.example` to `.env` for local runs.
