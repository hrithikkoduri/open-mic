# Agent Playground

Test your AI agent against simulated users on Runta. Your own Claude Code
reasons; this repo's MCP server and runner enforce the rules. You end up
with a PR: one commit per round of fixes.

- [SPEC.md](SPEC.md): what it is, how it works, the decisions behind it
- [ROADMAP.md](ROADMAP.md): milestones, in order
- [FRICTION.md](FRICTION.md): what we found trying Runta, each item verified

Status: scaffold. See the roadmap for what works.

## Layout

```
packages/core      contracts: plan, agent config, adapter protocol, results (zod)
packages/runta     Runta REST client for what the SDK doesn't wrap
packages/mcp       MCP server plugged into the user's Claude Code
packages/harness   on the agent computer: harness, adapter turns, fake service
packages/runner    `apl` CLI and the round runner
packages/progress-page   the live progress page (Vite + React)
```

## Commands

```bash
npm install
npm run build        # dist/apl.mjs (the `apl` command) and dist/apl-harness.mjs
npm link             # puts `apl` on your PATH
apl login            # your Runta token, typed hidden; saved to ~/.config/agent-playground/credentials.json (mode 600)
apl key set openai   # your OpenAI key, typed hidden; stored as a Runta secret, never on your disk
apl status           # signed in? which keys are stored? (never prints values)
npm run typecheck
npm test
npm run mcp          # start the MCP server on stdio
npm run progress-page   # progress page dev server
```

Credentials: none are committed. Copy `.env.example` to `.env` for local runs.
