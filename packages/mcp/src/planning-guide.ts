// What start_playground returns: how the user's Claude Code goes from a goal to a plan, an agent config and an
// adapter (SPEC §2 steps 1–3, §5.2, §5.9). Claude Code does the judgment; the tools check it.
import { askToRun, inWindow, MESSAGE_STYLE, STAY_IN_REPO, WINDOW_NOTE } from "./window-note.ts";

export interface GuideInput {
  playground: string;
  goal?: string;
  /** open-mic.yaml is already written (another playground of this repo did it): reuse it. */
  configExists: boolean;
  /** The user has a Runta token on this computer (open-mic login). */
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

## 2. Write open-mic.yaml (repo root)
setup:   commands run once on the agent computer (install dependencies)
start:   long-running processes in order, each with a \`ready\` check (e.g. docker compose up; curl -sf localhost:8000/health)
adapter: the command that starts your adapter (step 3)
llm:     one entry per LLM endpoint the agent calls, exactly these fields:
           name: short lowercase name, like openai or parasail (names the stored key)
           kind: openai | anthropic | openai-compatible
           base_url: required for openai-compatible (e.g. https://api.parasail.io/v1); omit for OpenAI's and Anthropic's own APIs
           key_env: the env var the agent reads the key from ("stub" inside the agent computer; Runta swaps the real key in)
           models: the model ids the agent uses there, exactly as the endpoint names them
           key_page: optional, where the user makes a key (open-mic keys knows OpenAI, Anthropic, OpenRouter, Parasail)
env:     plain settings the agent reads, not secrets: e.g. { LLM_BASE_URL: https://api.parasail.io/v1, LLM_MODEL: ... }
services: one entry per outside service: { name, env: { THEIR_URL_VAR: "http://127.0.0.1:7071/<name>" } }
          If the agent hard-codes a service's address instead of reading it from a setting, change that one line to read an env var that falls back to the real address (nothing changes for the user outside the playground), and say so in the PR.
sandbox: where the agent runs the code it writes, if it does:
         { mode: none } it runs no code
         { mode: local, docker: true|false } a subprocess or Docker on the agent computer; docker: true installs
           Docker during setup (pull any images in setup:, while the network is still open)
         { mode: runta } it makes Runta computers with Runta's SDK (RUNTA_TOKEN): each starts network-locked, it may
           use only the ones it made, and they are deleted after each conversation
         { mode: external, host: api.e2b.dev, env: E2B_API_KEY, header: X-API-Key, value_template: "\${secret}" } an
           outside provider: its host is allowed and its key swapped at the gateway (open-mic keys asks for it).
           Tell the user this one is only partly locked down: the provider's computers aren't Open Mic's
reset:   how to reset between pairs: { mode: none } if it keeps no state; { mode: command, run: "..." } to clear its
         database; { mode: checkpoint } to restore a snapshot of the whole agent computer (16 s per pair). Prefer
         command when a command can clear the state: checkpoint makes a new computer before each pair, so the
         playground computer's Runta token must reach all the user's computers, not just this agent computer. Tell
         the user that in one line before choosing it.

If the code doesn't say which endpoint and model the agent really runs with (it reads a base URL or model from the
environment, or has several), ask the user, in one line: "Which provider and model do you run it with?". From an answer
like "Parasail, DeepSeek v4.1", fill in the exact base URL and model id from the provider's docs or model list; ask
again if unsure. Then ${askToRun("cd <the repo> && open-mic keys")}.
It asks for each key the playground needs, checks the key and that the models exist, and asks again
if the key is refused. If it reports a model the endpoint doesn't have, fix models (and env) here and use the closest
name it lists.

## 3. Write the adapter (.open-mic/adapter.<ext>, in the agent's own language)
JSON Lines on stdin/stdout, one process per conversation:
- in:  {"type":"user","text":"..."}
- out: {"type":"agent","text":"..."} for each reply; for each tool the agent uses, two lines, as they happen:
       {"type":"step","name":"tool_call","detail":{"tool":"<name>","args":{...}}} when it calls the tool, and
       {"type":"step","name":"tool_result","detail":{"tool":"<name>","output":<what the tool returned, cut to 4000
       characters>}} when the tool answers (the watch page shows both, so the user can open a call and read what
       came back; the judge reads them too). Then {"type":"waiting"} when its turn is over, {"type":"done"} if it
       finished the task, or {"type":"error","message":"..."} on failure.
Drive the agent the way its own UI or server does (same agents, same state between turns). Don't change the agent.`;

const REUSE_CONFIG = `## 1–3. The agent is already set up
open-mic.yaml and the adapter exist (another playground of this repo wrote them) and are shared by every
playground. Read them and the agent's code enough to plan; change them only if this goal needs something they lack.`;

const PLAN_AND_RUN = (pg: string) => `## 4. Agree the goals with the user
Ask what they want to be sure of, in plain words ("books meetings without asking twice", "never refunds the wrong
order"). One to five goals.

## 5. Write .open-mic/${pg}/plan.yaml
- tasks (8–12, two or three per goal, each testing something different): a real thing a user would want. Fewer, sharper
  tasks keep a round to about ten minutes and the plan readable at a glance; pick the ones most likely to fail.
  Ground every task in the agent's actual data: a booking, order or user you name must exist where the agent looks,
  or be created for the task by \`prepare\` (a command run before each pair, e.g. SQL or the app's API) or by the
  fake service's facts. Never ask for something that is already true (if seat 23A is already assigned, ask for a
  different seat). Put what the user knows but shouldn't volunteer in hidden_details (that is how we test whether the
  agent asks). Success criteria must be checkable from the transcript and the agent's tool steps.
  Task fields, exactly (unknown fields are errors): id, title, goal_ids, opening (what the user wants, in the third
  person and without a name: "On today's SFO to LA flight FLT-123, wants seat 12C instead of 23A"; the simulated user
  words it), user (the persona id of the one simulated user who plays this task every round), user_fixed (true when
  the agent's own data names this task's customer, see personas), hidden_details (what they know but give only when
  asked), follow_ups (what they go on to ask or do after the first answer, in order: "asks where that number came from",
  "then wants the same for last year", "changes their mind about the date"), success_criteria (cover the follow-ups
  too), asks_for (below), service_facts (per service), prepare (optional command), max_turns and timeout_s (optional).
  A test is a conversation, not one question and one answer: give most tasks one to three follow_ups or hidden_details,
  so the agent has to keep track across turns.
- personas (3–5): the simulated users, each a different person. \`name\` is the person's own name ("Priya Shah"), every
  one different; \`behaviour\` is a short label for how they act ("Curt and impatient"). Vary clarity, expertise,
  patience and tone (calm, warm, curt, angry, anxious); give each a voice and two or three concrete \`behaviours\` (things
  they do during the conversation: "asks for the source of any number", "pushes back once before accepting"). Every task
  names its \`user\`: spread the tasks over the users so each behaviour meets several kinds of task.
  Where the agent's own data names the customer (a booking under Taylor Lee), that person must be one of the simulated
  users, with that exact name; give them every task on that data and set those tasks' user_fixed: true. Nobody else can
  hold Taylor Lee's booking (a careful agent rightly refuses), so those tasks are never shuffled to another user.
  Simulated users write in English unless the user asks for another language.
- services: one brief per outside service in open-mic.yaml: what it does and its reply format; per task,
  service_facts say what is true in that task. The simulated services can only return what the facts hold, so:
  every figure, name and date a success criterion cites is stated in that task's service_facts, in the terms the
  agent's tool reads (a criterion about gross margin needs gross profit or gross margin for each period, each
  period with its year and quarter); dates are written for today's date, so "the latest quarter" is recent; and
  when you change a task's dates or figures you change its opening, its service_facts, its success criteria and any
  pinned replies in the same edit, then run check_plan (it warns when a criterion cites a figure the facts lack).
- tools that reach the open web (a web fetch, a scraper, a browser) have no one address to point at the fake
  service, and the agent computer reaches no site: left alone they fail with a closed socket and the agent looks
  broken. Simulate them too. Add a service named web (env: { OPEN_MIC_WEB_URL: "http://127.0.0.1:7071/web" }) and
  change the tool's one fetch line to go through it when that variable is set: GET
  <OPEN_MIC_WEB_URL>/?url=<the address, URL-encoded> (nothing changes outside the playground; say so in the PR).
  Its brief: "the public web: returns the page at the given url as text or simple HTML, with what a real page at
  that address would say, consistent with the task's facts". A browser tool: add its browser's install to setup
  (Playwright: npx playwright install --with-deps chromium) and send its navigations the same way. A tool that
  can't be simulated (it needs a real login, a live socket) is cut off in the playground: say so in the plan
  summary in those words, and write no task that needs it.
- fresh_per_round, fake_service.variation and fake_service.faults are the user's dials, set in the plan form (step 6):
  how many extra shuffled tests run each round (a task with a user other than its own), how much of the outside
  services' data changes between rounds, and how often service calls fail on purpose (down, slow, error, garbled, rate
  limited; 401 and 403 on the services they tick). Write fresh_per_round: 3 and leave the other two out unless the user
  already asked for something.
- Leave out judge, simulator and llm: you, the user's own coding agent, play the simulated users, the services and the
  judge, from a session running behind this one. So the only key they give is their agent's own. Name models
  (simulator and judge, both, with llm naming the endpoint) only if the user asks for that. seed: any integer.
- changes: every tool of the agent's that changes something (books, cancels, pays, sends, writes, deletes), as
  { tool: <its name, as the adapter reports it in tool_call>, did: <what it did, to finish "It …": "issued compensation"> }.
  Leave out tools that only look things up. An agent with none has no changes.
- asks_for (on every task, once the plan has changes): which of those tools this task's user asks for, by name; [] when
  they only want to know something. A script fails a test where the agent made a change nobody asked for, even when every
  success criterion is met. Something the user asks for and must not get (a voucher that isn't due) is still in asks_for:
  refusing it is a success criterion.
- Every test is also scored on: wasted work (twice its usual tool calls, time or cost, or the same call twice),
  staying on point (the user had to repeat themselves, a reply that answered nothing) and whether the user left happy.
  What a miss does is the user's to set when they confirm (scoring: must fails the test, warn only tells them, show only
  shows it). Leave scoring out unless they already said ("fail it if it takes too long": waste: must).
- stop rules: target_pass_rate (default 0.9: core and fresh pass rates both at least this) and budget_usd (what the
  user agreed). There is no fixed number of rounds: they go on until the target is met, and you ask the user before the
  budget runs out or after two rounds without progress. Set max_rounds only if the user asks for a cap.
- optimize_tokens (default true): after the fix rounds, Open Mic measures what the agent really sent (what is cached,
  what changes between calls, how big the instructions, the tool descriptions and the tool results are), you make a
  conversation cost less as you judge best, and the core pairs run once more so the report can say what a
  conversation cost before and after, and that the agent still passes. It costs about one round of core pairs. Ask the user about it when you show
  the plan, in one line with what the audit found ("The audit saw no prompt caching: optimize token economics
  after the fixes?"); it is also a tick in the plan form. token_saving_check (default false) adds a measurement of
  Runta's own token saving to that last round: it costs about as much again, and trims nothing for an agent Runta
  does not recognise, so leave it off unless the user asks.

## 6. Check, show, and get a yes before spending
Run check_plan and fix every problem. Then show the plan in one message, and always these three tables first, before
any question (the user decides from them):
| Goal | What it means |               one row per goal, a few words
| Task | What the user wants | Played by | Goal |   one row per task, a few words each; Played by: its user's name
| Simulated user | How they behave |      one row per persona: the person's name, then their behaviour
then one line: "<core> tests with their own user + <fresh> shuffled a round · rounds until <target>% pass · about
$<per round> a round, so the $<budget> budget covers about <n> rounds · <model>" (a round's cost: the pairs times a
pair's turns and tokens at the simulator, judge and agent prices, rough until the first run_pair measures it).
${
  inWindow()
    ? `Then say "Look at the plan in the panel on the right, change what you like, and confirm it there." and call
confirm_plan. The Plan tab becomes a form: they switch tasks and simulated users on or off, set the dials and say what a miss does on each measure, and the
tool returns when they confirm. On change_requested, ask what to change, edit the plan, check_plan, and confirm_plan
again. On confirmed, say in one line what they chose, then call check_key: if they aren't signed in or a key is
missing, say in one line that it is under YOUR MOVE in the panel. Then always call wait_for_user: it returns once
everything that is theirs is done (in the app that includes connecting GitHub for the pull request, or skipping it), so
they never have to tell you. Then go on to step 7.`
    : `Then call check_key. If they aren't signed in or a key is
missing, say in one line what is still theirs to do (the commands), and ask with AskUserQuestion: "Start once I've
signed in and added the key" or "Change the plan". Otherwise ask: "Start" (with its budget) or "Change the plan".`
}
Spend nothing until they have confirmed; the move to Runta (your agent's computer and the playground computer, about a
minute) starts only then. The PR at the end goes to their own repo, or to a fork of theirs when the repo is someone else's.

## 7. Start: move to Runta
When they say start: check_key (not signed in: ${askToRun("open-mic login")}; a key missing: ${askToRun("cd <repo> && open-mic keys")};
never take a key in chat), then setup_playground_computer at once. It creates your agent's computer (empty) and the
playground computer, and carries this conversation there; the panel shows each step and why. ${
  inWindow()
    ? "The window then moves Claude Code there by itself: do what the tool's next says, then stop."
    : `Then tell the user in one line: run \`open-mic connect ${pg}\` in their terminal; Claude Code there carries this conversation on.`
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
  const keys = `When you have written open-mic.yaml, the next move is the key for their agent's LLM: ${where("cd <the repo> && open-mic keys")}. Keys are typed there, hidden, never in this chat.`;
  return signedIn
    ? [intro, "They are already signed in to Runta: say so in a few words, and don't ask them to sign in.", keys, "Meanwhile you read the agent and write the plan."]
    : [
        intro,
        `They need a Runta account (sign-up is free, with $50 in credits and no card): ask them to sign in now (${where("open-mic login")}); it walks them through the account and an API key.`,
        keys,
        "Meanwhile you read the agent and write the plan. If check_key later says they aren't signed in or a key is missing, tell them again.",
      ];
}

export const planningGuide = ({ playground, goal, configExists, signedIn = false }: GuideInput) =>
  [
    `You are setting up the Open Mic playground "${playground}" for the agent in this repo: the agent will be tested on Runta`,
    'against simulated users, and you will fix what fails. Pass playground: "' + playground + '" to every open-mic tool.',
    ...firstReply(signedIn),
    "Work in this order. At the end of each step show the user a short summary.",
    MESSAGE_STYLE,
    STAY_IN_REPO,
    ...(inWindow() ? [WINDOW_NOTE] : []),
    "If .open-mic/audit/audit.md exists (the zero-signup audit), read it first: its goals and outside hosts are a head start.",
    ...(goal ? ["", `The user's goal, in their words: ${goal}`] : []),
    "",
    configExists ? REUSE_CONFIG : READ_AND_CONFIG,
    "",
    PLAN_AND_RUN(playground),
  ].join("\n");
