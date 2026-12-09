// What start_playground returns: how the user's Claude Code goes from a goal to a plan, an agent config and an
// adapter (SPEC §2 steps 1–3, §5.2, §5.9). Claude Code does the judgment; the tools check it.
import { askToRun, inWindow, MESSAGE_STYLE, STAY_IN_REPO, WINDOW_NOTE } from "./window-note.ts";

export interface GuideInput {
  playground: string;
  goal?: string;
  /** agent-playground.yaml is already written (another playground of this repo did it): reuse it. */
  configExists: boolean;
  /** The user has a Runta token on this computer (apl login). */
  signedIn?: boolean;
}

const READ_AND_CONFIG = `## 1. Read the agent (no changes yet)
## 1. Read the agent (no changes yet)
Find out, from the code itself:
- How it runs: one process, a server (and which port and health route), server + worker + database, or docker compose.
- Its LLM calls: how it reaches the model (an SDK, a framework, plain HTTP), which endpoint (OpenAI, Anthropic, or an
  OpenAI-compatible API such as OpenRouter or Parasail, often set by a base-URL variable), which models, and the env
  vars it reads for the key, the base URL and the model.
- Its tools, and every outside service it calls (URL, SDK, env var). Note any sandbox it uses (E2B, Modal, Docker).
- Its data: what bookings, orders, users, documents… it can actually see, and where they live: in its own code
  (demo data), in an outside service, or in its own database.
- How a conversation reaches it: an HTTP endpoint, a CLI command, or a function you can import.

## 2. Write agent-playground.yaml (repo root)
setup:   commands run once on the agent computer (install dependencies)
start:   long-running processes in order, each with a \`ready\` check (e.g. docker compose up; curl -sf localhost:8000/health)
adapter: the command that starts your adapter (step 3)
llm:     one entry per LLM endpoint the agent calls, exactly these fields:
           name: short lowercase name, like openai or parasail (names the stored key)
           kind: openai | anthropic | openai-compatible
           base_url: required for openai-compatible (e.g. https://api.parasail.io/v1); omit for OpenAI's and Anthropic's own APIs
           key_env: the env var the agent reads the key from ("stub" inside the agent computer; Runta swaps the real key in)
           models: the model ids the agent uses there, exactly as the endpoint names them
           key_page: optional, where the user makes a key (apl keys knows OpenAI, Anthropic, OpenRouter, Parasail)
env:     plain settings the agent reads, not secrets: e.g. { LLM_BASE_URL: https://api.parasail.io/v1, LLM_MODEL: ... }
services: one entry per outside service: { name, env: { THEIR_URL_VAR: "http://127.0.0.1:7071/<name>" } }
          If the agent hard-codes a service's address instead of reading it from a setting, change that one line to read an env var that falls back to the real address (nothing changes for the user outside the playground), and say so in the PR.
sandbox: { mode: none | local | runta | external }
reset:   how to reset between pairs: { mode: none } if it keeps no state; { mode: command, run: "..." } to clear its
         database; { mode: checkpoint } to restore a snapshot of the whole agent computer (16 s per pair)

If the code doesn't say which endpoint and model the agent really runs with (it reads a base URL or model from the
environment, or has several), ask the user, in one line: "Which provider and model do you run it with?". From an answer
like "Parasail, DeepSeek v4.1", fill in the exact base URL and model id from the provider's docs or model list; ask
again if unsure. Then ${askToRun("cd <the repo> && apl keys")}.
It asks for each key the playground needs, checks the key and that the models exist, and asks again
if the key is refused. If it reports a model the endpoint doesn't have, fix models (and env) here and use the closest
name it lists.

## 3. Write the adapter (.agent-playground/adapter.<ext>, in the agent's own language)
JSON Lines on stdin/stdout, one process per conversation:
- in:  {"type":"user","text":"..."}
- out: {"type":"agent","text":"..."} for each reply, {"type":"step","name":"tool_call","detail":{...}} for each tool
       call or result you can see, then {"type":"waiting"} when its turn is over, {"type":"done"} if it finished the
       task, or {"type":"error","message":"..."} on failure.
Drive the agent the way its own UI or server does (same agents, same state between turns). Don't change the agent.`;

const REUSE_CONFIG = `## 1–3. The agent is already set up
agent-playground.yaml and the adapter exist (another playground of this repo wrote them) and are shared by every
playground. Read them and the agent's code enough to plan; change them only if this goal needs something they lack.`;

const PLAN_AND_RUN = (pg: string) => `## 4. Agree the goals with the user
Ask what they want to be sure of, in plain words ("books meetings without asking twice", "never refunds the wrong
order"). One to five goals.

## 5. Write .agent-playground/${pg}/plan.yaml
- tasks (8–12, two or three per goal, each testing something different): a real thing a user would want. Fewer, sharper
  tasks keep a round to about ten minutes and the plan readable at a glance; pick the ones most likely to fail.
  Ground every task in the agent's actual data: a booking, order or user you name must exist where the agent looks,
  or be created for the task by \`prepare\` (a command run before each pair, e.g. SQL or the app's API) or by the
  fake service's facts. Never ask for something that is already true (if seat 23A is already assigned, ask for a
  different seat). Put what the user knows but shouldn't volunteer in hidden_details (that is how we test whether the
  agent asks). Success criteria must be checkable from the transcript and the agent's tool steps.
  Task fields, exactly (unknown fields are errors): id, title, goal_ids, opening (who the user is and what they
  want, in the third person: "Taylor Lee, flying SFO to LA today, wants seat 12C"; the persona words it; the user's
  name, booking or account appear only here and in hidden_details, never in a persona), hidden_details
  (what they know but give only when asked), success_criteria, service_facts (per service), prepare (optional
  command), max_turns and timeout_s (optional).
- personas (3–5): ways of behaving, not people. \`name\` is a short label for the behaviour ("Calm and precise",
  "Curt and impatient"), never a person's name: who the user is comes from each task, so it matches the agent's data
  (a persona named Priya holding Taylor Lee's booking is two people, and a careful agent rightly refuses). Vary clarity,
  expertise, patience and tone (calm, warm, curt, angry, anxious); give each a couple of concrete behaviours and a
  voice. Simulated users write in English unless the user asks for another language.
- services: one brief per outside service in agent-playground.yaml: what it does and its reply format; per task,
  service_facts say what is true in that task.
- fake_service.variation (0 to 1, default 0): how much the outside services' replies change between rounds. 0 replays
  each recorded reply so rounds compare like for like; 0.3 writes about 3 in 10 of them anew each time; 1 writes all of
  them anew. Leave it at 0 unless the user asks for varied service data, and tell them a higher number makes rounds
  harder to compare.
- simulator, judge: a cheap model with a price. They (and the fake services) call the playground's own endpoint:
  \`llm\` names one from agent-playground.yaml (OpenAI or OpenAI-compatible); unset, it is the agent's first such
  endpoint, else OpenAI. Pick a model that endpoint has: gpt-5.4-mini on OpenAI, openai/gpt-5.4-mini on OpenRouter, a
  small model the endpoint lists elsewhere. seed: any integer.
- stop rules: target_pass_rate (default 0.9: core and fresh pass rates both at least this) and budget_usd (what the
  user agreed). There is no fixed number of rounds: they go on until the target is met, and you ask the user before the
  budget runs out or after two rounds without progress. Set max_rounds only if the user asks for a cap.
- token_saving_check (default true): after the rounds, the agent's LLM requests from the last round are sent again with
  Runta's token saving off and on, and the core pairs run once with it on; the report shows the saving and whether the
  agent still passes. It costs about one round of core pairs; the user can skip it.

## 6. Check, show, and get a yes before spending
Run check_plan and fix every problem. Then show the plan in one message, and always these three tables first, before
any question (the user decides from them):
| Goal | What it means |               one row per goal, a few words
| Task | What the user wants | Played | Goal |   one row per task, a few words each; Played: its core pair's persona
| Simulated user | How they behave |      one row per persona, by its label ("Calm and precise"), never an id
then one line: "<core> core + <fresh> new pairs a round · rounds until <target>% pass · about $<per round> a round, so the
$<budget> budget covers about <n> rounds · <model>" (a round's cost: the pairs times a pair's turns and tokens at the
simulator, judge and agent prices, rough until the first run_pair measures it).
${inWindow() ? 'Then "The Plan view in the panel shows it too." ' : ""}Then call check_key. If they aren't signed in or a key is
missing, say in one line what is still theirs to do (${inWindow() ? "it is under YOUR MOVE in the panel" : "the commands"}), and ask
with AskUserQuestion: "Start once I've signed in and added the key" or "Change the plan"; on the first, call wait_for_user
(it returns once both are done in the panel, so they never have to tell you), then go on to step 7. Otherwise ask: "Start" (with
its budget; description: "moves to Runta: your agent's computer and the playground computer, about a minute; then I
test your agent and run the rounds there, you can watch, and the PR opens from your GitHub account (your gh login)") or "Change the plan". Spend nothing until they say yes;
if they say start while a key is still missing, check_key again and say what is missing.

## 7. Start: move to Runta
When they say start: check_key (not signed in: ${askToRun("apl login")}; a key missing: ${askToRun("cd <repo> && apl keys")};
never take a key in chat), then setup_playground_computer at once. It creates your agent's computer (empty) and the
playground computer, and carries this conversation there; the panel shows each step and why. ${
  inWindow()
    ? "The window then moves Claude Code there by itself: do what the tool's next says, then stop."
    : `Then tell the user in one line: run \`apl connect ${pg}\` in their terminal; Claude Code there carries this conversation on.`
} If it fails, tell the user its error in plain words and stop.
Everything after this happens on the playground computer, never here: installing the agent on its computer, the
first test conversation, the rounds (setup_agent_computer, try_pair, run_pair and start_round refuse on the laptop).`;

/**
 * What Claude Code tells the user first. Signed in already: that, and that the next move (the LLM key) comes once it has
 * read the agent. Not signed in: what Runta is, and to sign in now, while it reads the agent.
 */
function firstReply(signedIn: boolean): string[] {
  const where = (command: string) => (inWindow() ? 'say: "Your move is in the panel on the right: click it and press Enter"' : `\`${command}\` in their own terminal`);
  const intro =
    "In your first reply, before reading or writing anything, tell the user in two or three short lines: the playground runs their agent on Runta (a locked-down cloud computer for the agent, and one where Claude Code runs the test rounds).";
  const keys = `When you have written agent-playground.yaml, the next move is the key for their agent's LLM: ${where("cd <the repo> && apl keys")}. Keys are typed there, hidden, never in this chat.`;
  return signedIn
    ? [intro, "They are already signed in to Runta: say so in a few words, and don't ask them to sign in.", keys, "Meanwhile you read the agent and write the plan."]
    : [
        intro,
        `They need a Runta account (sign-up is free, with $50 in credits and no card): ask them to sign in now (${where("apl login")}); it walks them through the account and an API key.`,
        keys,
        "Meanwhile you read the agent and write the plan. If check_key later says they aren't signed in or a key is missing, tell them again.",
      ];
}

export const planningGuide = ({ playground, goal, configExists, signedIn = false }: GuideInput) =>
  [
    `You are setting up the Agent Playground playground "${playground}" for the agent in this repo: the agent will be tested on Runta`,
    'against simulated users, and you will fix what fails. Pass playground: "' + playground + '" to every agent-playground tool.',
    ...firstReply(signedIn),
    "Work in this order. At the end of each step show the user a short summary.",
    MESSAGE_STYLE,
    STAY_IN_REPO,
    ...(inWindow() ? [WINDOW_NOTE] : []),
    "If .agent-playground/audit.md exists (the zero-signup audit), read it first: its goals and outside hosts are a head start.",
    ...(goal ? ["", `The user's goal, in their words: ${goal}`] : []),
    "",
    configExists ? REUSE_CONFIG : READ_AND_CONFIG,
    "",
    PLAN_AND_RUN(playground),
  ].join("\n");
