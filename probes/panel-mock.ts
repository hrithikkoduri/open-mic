// The apl panel's states, drawn by the real renderers at a realistic width, for looking at without a live run:
// FORCE_COLOR=1 npx tsx probes/panel-mock.ts > frames.ansi   (frames separated by form feeds)
import { renderTop } from "../packages/runner/src/panel.ts";
import { auditTab, planTab, roundsTab, tabBar, type Tab } from "../packages/runner/src/panel-tabs.ts";
import { conversationView } from "../packages/runner/src/panel-views.ts";
import { windowView, type WindowFacts } from "../packages/runner/src/window-view.ts";

const W = 66;
const plan = {
  goals: [
    { id: "right-booking", text: "Changes only the booking the customer named." },
    { id: "confirm-first", text: "Confirms before changing anything." },
  ],
  tasks: [
    { id: "a", title: "Taylor wants seat 12C on FLT-123", goal_ids: ["right-booking"] },
    { id: "b", title: '"Cancel my flight", with no details', goal_ids: ["confirm-first", "right-booking"] },
    { id: "c", title: "Morgan rebooks on the afternoon NY982", goal_ids: ["confirm-first"] },
    { id: "d", title: "Taylor only wants flight status", goal_ids: ["confirm-first"] },
  ],
  personas: [
    { id: "p1", name: "Priya", voice: "calm and precise, one detail at a time" },
    { id: "p2", name: "Marcus", voice: 'rushed at the gate, "just do it"' },
  ],
};
const audit =
  "# Agent audit\n\n- **Secrets:** none found.\n- **Outside hosts:** 0 besides OpenAI.\n- **Token waste:** 0 of 10 tools return a kind Runta trims.\n\n## Risks\n1. `cancel_flight` cancels with no confirmation (`tools.py:342`).\n2. Users can get the wrong booking (`demo_data.py:85`).";
const base: WindowFacts = { playground: "safe-changes", auditDone: true, planWritten: true, configWritten: true, where: "your laptop" };

function frame(facts: WindowFacts, tab: Tab, body: string[]): string {
  return [...renderTop(windowView(facts), W).lines, ...tabBar(tab, W).lines, ...body].join("\n");
}

const running: WindowFacts = {
  ...base,
  signedIn: true,
  missingKeys: [],
  agentComputer: true,
  playgroundComputer: true,
  where: "the playground computer",
  link: "https://8080-01a25c7e.runta.dev/?t=x",
  remote: {
    maxRounds: 4,
    pairsPerRound: 7,
    stopped: false,
    state: {
      playground_id: "x",
      status: "running",
      budget: { limit_usd: 20, spent_usd: 1.2, warned: false },
      rounds: [
        {
          n: 1,
          status: "running",
          started_at: "2026-12-08T10:00:00Z",
          usd: 0,
          core_pass_rate: 0.5,
          pairs: [
            { task_id: "b", persona_id: "p2", kind: "core", status: "done", pass: false, reason: "Cancelled PA441." },
            { task_id: "a", persona_id: "p1", kind: "core", status: "running" },
          ],
        },
      ],
    },
  },
};

const frames = [
  frame({ ...base, planWritten: false, configWritten: false, playground: undefined }, "Audit", auditTab(audit, W)),
  frame({ ...base, signedIn: false }, "Plan", planTab(plan, {}, W, 1).lines),
  frame({ ...base, signedIn: true, missingKeys: ["openai"] }, "Plan", planTab(plan, {}, W, 0).lines),
  frame(running, "Rounds", roundsTab([{ n: 1, running: true, core: 0.5, failures: [{ task_id: "b", persona_id: "p2", reason: "Cancelled PA441 instead of asking which booking." }] }], W, 0).lines),
  frame(
    running,
    "Rounds",
    conversationView(
      {
        live: false,
        run: {
          verdict: { pass: false, reason: "It cancelled PA441 without asking which booking.", blame: "agent" },
          turns: [
            { role: "user", text: "cancel my flight. now." },
            { role: "step", text: "tool_call cancel_flight {}" },
            { role: "agent", text: "Done — PA441 is cancelled." },
          ],
        },
      },
      '"Cancel my flight" · round 1',
      "Marcus",
      W,
    ),
  ),
];
console.log(frames.join("\n\f\n"));
