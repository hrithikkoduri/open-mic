#!/bin/sh
# Self-healing check: a headless Claude Code, with only our MCP and the open-mic skill, runs a pair that
# crashes the airline agent's server, reads the failure, fixes the agent, reruns setup and the pair.
# Output: probes/out/m5-heal.txt. Run: sh probes/m5-heal.sh
set -e
cd "$HOME/dev/airline-agent-m5"
"$HOME/.local/bin/claude" -p \
  --mcp-config "$HOME/dev/agent-playground/probes/m5-mcp.json" --strict-mcp-config \
  --permission-mode acceptEdits \
  --allowedTools "mcp__open-mic__check_plan,mcp__open-mic__check_key,mcp__open-mic__setup_agent_computer,mcp__open-mic__try_pair,mcp__open-mic__run_pair,Read,Edit,Write,Glob,Grep" \
  -- "Use the open-mic MCP on this repo. Run run_pair for task number-given-upfront with persona spanish-speaker. If the pair errors or the result shows the agent crashing (process_log, step errors, before_pair restarts), find the cause in the agent's code, fix it with the smallest change, run setup_agent_computer again, and run the same pair again. Repeat until the pair completes without a crash (the judge may still fail it for the agent's behaviour; that is fine). Do not change the plan. At the end, say in a few lines: what crashed, what you changed (file and line), and the final verdict." \
  | tee "$HOME/dev/agent-playground/probes/out/m5-heal.txt"
