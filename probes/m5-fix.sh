#!/bin/sh
# M5 follow-up: the same headless Claude Code fixes whatever check_plan reports in ~/dev/airline-agent-m5.
# Run: sh probes/m5-fix.sh
set -e
cd "$HOME/dev/airline-agent-m5"
"$HOME/.local/bin/claude" -p \
  --mcp-config "$HOME/dev/agent-playground/probes/m5-mcp.json" --strict-mcp-config \
  --permission-mode acceptEdits \
  --allowedTools "mcp__agent-playground__check_plan,Read,Write,Edit,Glob,Grep" \
  -- "Run the agent-playground check_plan tool on this repo and fix every problem it reports in .agent-playground/plan.yaml, keeping each task's meaning: a task's opening says who the user is and what they want, in the third person. Stop when check_plan reports no problems, then say in two lines what you changed." \
  | tee "$HOME/dev/agent-playground/probes/out/m5-fix.txt"
