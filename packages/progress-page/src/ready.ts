// Before the first round: what gets the agent ready to be tested, step by step, and where that is now. Worked out from
// the same events as everything else, so the app and the watch page show the same list.
import type { ClaudeEvent, WatchRun } from "@open-mic/core";

export interface ReadyStep {
  key: string;
  label: string;
  state: "done" | "now" | "next";
  /** When it began (ms), once it has. */
  since?: number;
  /** What it is on right now, for a step that takes a while. */
  doing?: string;
}

/** Each step, by the tool that starts it, and how it reads before, during and after. */
const STEPS = [
  { tool: "setup_playground_computer", next: "Turn on its computers", now: "Turning on its computers", done: "Its computers are on" },
  { tool: "setup_agent_computer", next: "Install your agent", now: "Installing your agent", done: "Your agent is installed" },
  { tool: "try_pair", next: "Check it answers", now: "Checking it answers", done: "It answers" },
  { tool: "run_pair", next: "Run one full test", now: "Running one full test", done: "One full test ran" },
] as const;

const time = (iso?: string) => (iso ? Date.parse(iso) : Number.NaN);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The steps, or undefined before the plan is confirmed and the first of them starts. */
export function ready(run: Pick<WatchRun, "activity">, events: ClaudeEvent[]): ReadyStep[] | undefined {
  // A step can be run again (a setup that failed, then fixed): the latest one started is the one it is on.
  let on = -1;
  let since: number | undefined;
  for (const e of events) {
    const step = e.kind === "moved" ? 1 : e.kind === "tool" ? STEPS.findIndex((s) => s.tool === e.tool) : -1;
    if (step < 0 || step === on) continue;
    on = step;
    since = time(e.at);
  }
  if (on < 0) return undefined;
  const job = run.activity?.steps?.find((s) => !s.done);
  // What it is on: the running job's step, else what the coding agent last said it was doing (fixing what it found, say).
  const said = events.findLast((e) => e.kind === "status");
  const doing = job && time(run.activity?.at) >= (since ?? 0) - 1000 ? capital(job.label) : said?.kind === "status" && time(said.at) > (since ?? 0) ? capital(said.now) : undefined;
  return [
    ...STEPS.map((s, i): ReadyStep => (i < on ? { key: s.tool, label: s.done, state: "done" } : i === on ? { key: s.tool, label: s.now, state: "now", since, ...(doing && { doing }) } : { key: s.tool, label: s.next, state: "next" })),
    { key: "round", label: "Start round 1", state: "next" },
  ];
}

/** "52 s", "1 min 40 s", "1 h 5 min": how long something has been going. */
export function lasted(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ""}`;
  return `${Math.floor(s / 3600)} h${Math.floor((s % 3600) / 60) ? ` ${Math.floor((s % 3600) / 60)} min` : ""}`;
}
