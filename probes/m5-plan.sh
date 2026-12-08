#!/bin/sh
# M5 check: a headless Claude Code session, with only our MCP, plans a fresh copy of the airline agent from one goal.
# It runs the start prompt's steps 1–6 (read the agent, write config, adapter and plan, check_plan) and stops before
# spending anything on Runta. Output: probes/out/m5-claude.txt; the files it writes land in ~/dev/airline-agent-m5.
# Run: sh probes/m5-plan.sh
set -e
cd "$HOME/dev/airline-agent-m5"
mkdir -p "$HOME/dev/agent-playground/probes/out"
"$HOME/.local/bin/claude" -p \
  --mcp-config "$HOME/dev/agent-playground/probes/m5-mcp.json" --strict-mcp-config \
  --permission-mode acceptEdits \
  --allowedTools "mcp__agent-playground__check_plan,Read,Write,Edit,Glob,Grep,Bash(ls:*),Bash(cat:*),Bash(find:*)" \
  -- "/mcp__agent-playground__start \"Never changes a booking other than the one the customer names, and asks for the confirmation number before changing anything\"

Do steps 1 to 6 only. For step 4, the user's goals are the one above plus: handles a customer who gives a wrong confirmation number first. For step 6, the user approves a budget of 3 dollars; finish when check_plan shows no problems and print the summary. Do not call check_key, setup_agent_computer, try_pair or run_pair." \
  | tee "$HOME/dev/agent-playground/probes/out/m5-claude.txt"
