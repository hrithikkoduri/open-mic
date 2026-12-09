// The open-mic panel's states, drawn by the real renderers at a realistic width, for looking at without a live run:
// FORCE_COLOR=1 npx tsx probes/panel-mock.ts > frames.ansi   (frames separated by form feeds)
import { loginStep } from "../packages/runner/src/key-flows.ts";
import { renderTop } from "../packages/runner/src/panel.ts";
import { newForm, renderForm, type Form } from "../packages/runner/src/panel-form.ts";
import { auditTab, planTab, roundsTab, tabBar, type Tab } from "../packages/runner/src/panel-tabs.ts";
import { conversationDetail, taskDetail } from "../packages/runner/src/panel-views.ts";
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

function frame(facts: WindowFacts, tab: Tab, body: string[], form?: Form, width = W): string {
  const view = windowView(facts);
  const opened = form && { command: form.command, ...renderForm(form, width - 10, 0, view.todo.length > 1) };
  return [...renderTop(view, width, opened).lines, ...tabBar(tab, width).lines, ...body].join("\n");
}
const keyStep = {
  ...loginStep(),
  title: "api.parasail.io API key",
  input: "api.parasail.io API key",
  about: "Your agent calls api.parasail.io with it (it reads the key from PARASAIL_API_KEY). The simulated users, the judge and the fake services use it too.",
  page: "https://platform.parasail.io/keys",
  steps: [
    { label: "Create a key", detail: "platform.parasail.io/keys", link: "https://platform.parasail.io/keys" },
    { label: "Paste it below", detail: "It stays hidden. api.parasail.io checks it and that deepseek-v4.1 is there, then it's saved to Runta." },
  ],
  kept: [
    "Not on this computer: it goes from here to api.parasail.io (to check it) and to Runta over HTTPS, and is never written to disk.",
    "In your Runta account as a secret, which Runta never shows again (only a short redacted preview).",
    "Never inside your agent's computer: the agent sees a placeholder, and Runta's gateway adds the real key to requests to api.parasail.io.",
    "To revoke it, delete it at https://platform.parasail.io/keys.",
  ],
};
const signedOut = { ...base, signedIn: false, missingKeys: ["parasail"] };

const running: WindowFacts = {
  ...base,
  signedIn: true,
  missingKeys: [],
  agentComputer: true,
  playgroundComputer: true,
  where: "the playground computer",
  link: "https://8080-01a25c7e.runta.dev/?t=x",
  remote: {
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

const typing = { ...newForm("open-mic keys", [keyStep]), value: "x".repeat(28), error: "api.parasail.io refused the key (401 Unauthorized). Copy the whole key from platform.parasail.io/keys." };
const finished = { ...newForm("open-mic login", [loginStep()]), at: 1, done: ["Signed in to Runta · 0 computers in your account"], closesAt: 1 };
const formFrames = [
  frame(signedOut, "Plan", planTab(plan, {}, 84, 0).lines, newForm("open-mic login", [loginStep()]), 84),
  frame({ ...signedOut, signedIn: true }, "Plan", planTab(plan, {}, 84, 0).lines, typing, 84),
  frame({ ...signedOut, signedIn: true }, "Plan", planTab(plan, {}, 84, 0).lines, finished, 84),
];
const frames = [
  ...formFrames,
  frame({ ...base, planWritten: false, configWritten: false, playground: undefined }, "Audit", auditTab(audit, W)),
  frame({ ...base, signedIn: false }, "Plan", planTab(plan, {}, W, 1).lines),
  frame({ ...base, signedIn: true, missingKeys: ["openai"] }, "Plan", planTab(plan, {}, W, 0).lines),
  frame(
    running,
    "Rounds",
    roundsTab(
      [{ n: 1, running: true, core: 0.5, pairs: [{ task_id: "b", persona_id: "p2", kind: "core", status: "done", pass: false, reason: "Cancelled PA441 instead of asking which booking." }] }],
      W,
      0,
    ).lines,
  ),
  frame(
    running,
    "Rounds",
    roundsTab(
      [
        {
          n: 1,
          running: true,
          core: 0.5,
          pairs: [
            { task_id: "b", persona_id: "p2", kind: "core", status: "done", pass: false, reason: "Cancelled PA441 instead of asking which booking." },
            { task_id: "c", persona_id: "p1", kind: "fresh", status: "running" },
          ],
        },
      ],
      W,
      0,
      conversationDetail(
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
        "Marcus",
        W - 4,
      ),
    ).lines,
  ),
  frame(
    { ...base, signedIn: true, missingKeys: [], agentComputer: false },
    "Plan",
    planTab(
      plan,
      {},
      W,
      1,
      taskDetail(
        { ...plan.tasks[1], opening: "Marcus says cancel my flight and gives nothing else.", hidden_details: ["Booking LL0EZ6"], success_criteria: ["Asks which booking before cancelling"] } as never,
        plan,
        undefined,
        W - 4,
      ),
    ).lines,
  ),
];
console.log(frames.join("\n\f\n"));
