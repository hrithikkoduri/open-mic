// The `start` prompt (/mcp__agent-playground__start): how the user's Claude Code goes from a goal to a plan,
// an agent config and an adapter (SPEC §2 steps 1–3, §5.2). Claude Code does the judgment; the tools check it.

export const PLANNING_GUIDE = `You are setting up Agent Playground for the agent in this repo: its own AI agent will be tested on Runta
against simulated users, and you will fix what fails. Work in this order, and show the user a short summary at the end
of each step.

## 1. Read the agent (no changes yet)
Find out, from the code itself:
- How it runs: one process, a server (and which port and health route), server + worker + database, or docker compose.
- Its LLM calls: SDK, provider (OpenAI or Anthropic), host, and the env var it reads its key from.
- Its tools, and every outside service it calls (URL, SDK, env var). Note any sandbox it uses (E2B, Modal, Docker).
- Its data: what bookings, orders, users, documents… it can actually see, and where they live: in its own code
  (demo data), in an outside service, or in its own database.
- How a conversation reaches it: an HTTP endpoint, a CLI command, or a function you can import.

## 2. Write agent-playground.yaml (repo root)
setup:   commands run once on the agent computer (install dependencies)
start:   long-running processes in order, each with a \`ready\` check (e.g. docker compose up; curl -sf localhost:8000/health)
adapter: the command that starts your adapter (step 3)
llm:     one entry per provider: { provider, host, env }. The key is "stub" inside the agent computer; Runta swaps it in
services: one entry per outside service: { name, env: { THEIR_URL_VAR: "http://127.0.0.1:7071/<name>" } }
sandbox: { mode: none | local | runta | external }
reset:   how to reset between pairs: { mode: none } if it keeps no state; { mode: command, run: "..." } to clear its
         database; { mode: checkpoint } to restore a snapshot of the whole agent computer (16 s per pair)

## 3. Write the adapter (.agent-playground/adapter.<ext>, in the agent's own language)
JSON Lines on stdin/stdout, one process per conversation:
- in:  {"type":"user","text":"..."}
- out: {"type":"agent","text":"..."} for each reply, {"type":"step","name":"tool_call","detail":{...}} for each tool
       call or result you can see, then {"type":"waiting"} when its turn is over, {"type":"done"} if it finished the
       task, or {"type":"error","message":"..."} on failure.
Drive the agent the way its own UI or server does (same agents, same state between turns). Don't change the agent.

## 4. Agree the goals with the user
Ask what they want to be sure of, in plain words ("books meetings without asking twice", "never refunds the wrong
order"). One to five goals.

## 5. Write .agent-playground/<playground>/plan.yaml
- tasks (15–30): each a real thing a user would want, testing one or more goals.
  Ground every task in the agent's actual data: a booking, order or user you name must exist where the agent looks,
  or be created for the task by \`prepare\` (a command run before each pair, e.g. SQL or the app's API) or by the
  fake service's facts. Never ask for something that is already true (if seat 23A is already assigned, ask for a
  different seat). Put what the user knows but shouldn't volunteer in hidden_details (that is how we test whether the
  agent asks). Success criteria must be checkable from the transcript and the agent's tool steps.
  Task fields, exactly (unknown fields are errors): id, title, goal_ids, opening (who the user is and what they
  want, in the third person: "Taylor Lee, flying SFO to LA today, wants seat 12C"; the persona words it), hidden_details
  (what they know but give only when asked), success_criteria, service_facts (per service), prepare (optional
  command), max_turns and timeout_s (optional).
- personas (3–6): vary clarity, expertise, patience, tone (calm, warm, curt, angry, anxious) and language (e.g. "es",
  "hi+en" for a natural Hindi-English mix); give each a couple of concrete behaviours and a voice.
- services: one brief per outside service in agent-playground.yaml: what it does and its reply format; per task,
  service_facts say what is true in that task.
- simulator, judge: a cheap model with a price (gpt-5.4-mini). seed: any integer. budget_usd: what the user agreed.

## 6. Check, show, and get a yes before spending
Run check_plan and fix every problem. Show the user: the goals, the task list (one line each), the personas, the
core pairs, and the budget. Spend nothing until they say yes.

## 7. First run
check_key (if a key is missing, ask the user to run \`apl key set <provider>\` in their own terminal; never take a
key in chat) → setup_agent_computer → try_pair with two or three scripted lines to prove the adapter works →
run_pair on one core pair. Show the transcript and the verdict.`;
