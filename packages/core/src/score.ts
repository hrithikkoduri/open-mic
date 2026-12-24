// Scores a finished test (SPEC §5.4). The judge says whether the test's own rules are met and whether the agent stayed on
// point; what the agent did to the world and how much work it took are counted here, from its recorded tool calls. A miss
// on a measure the user marked "must" fails the test; any other miss is only told.
import { DEFAULT_SCORING, type Scored, type MeasureId, type Say } from "./measures.ts";
import type { Plan, Task } from "./plan.ts";
import type { Verdict } from "./results.ts";

interface ScoredTurn {
  role: "user" | "agent" | "step";
  text: string;
}
export interface ToolCall {
  tool: string;
  args: string;
  /** Its place in the conversation. */
  at: number;
}

/** The agent's tool calls, as the adapter reports them: a step named tool_call with the tool and its arguments. */
export function toolCalls(turns: ScoredTurn[]): ToolCall[] {
  return turns.flatMap((t, at) => {
    if (t.role !== "step" || !t.text.startsWith("tool_call ")) return [];
    try {
      const d = JSON.parse(t.text.slice("tool_call ".length)) as { tool?: unknown; args?: unknown };
      return typeof d.tool === "string" ? [{ tool: d.tool, args: JSON.stringify(d.args ?? null), at }] : [];
    } catch {
      return []; // cut short: nothing can be said about it
    }
  });
}

/** How much work one test took. */
export interface Work {
  calls: number;
  seconds: number;
  /** The agent's own cost. */
  usd: number;
}

const median = (n: number[]) => [...n].sort((a, b) => a - b)[Math.floor((n.length - 1) / 2)];
/** What a task usually takes: the middle of the times the agent passed it in earlier rounds. Undefined before it ever has. */
export function usualWork(passed: Work[]): Work | undefined {
  if (!passed.length) return undefined;
  return { calls: median(passed.map((w) => w.calls)), seconds: median(passed.map((w) => w.seconds)), usd: median(passed.map((w) => w.usd)) };
}

/** Twice the usual, and by enough to matter: going from one call to two is not waste. */
const WASTE = { times: 2, calls: 3, seconds: 30, usd: 0.03 };
const over = (now: number, usual: number, least: number) => now >= usual * WASTE.times && now - usual >= least;
const count = (n: number) => `${n} tool call${n === 1 ? "" : "s"}`;

/** The same call with the same arguments, made again before the user said anything more. */
function repeated(turns: ScoredTurn[], calls: ToolCall[]): ToolCall | undefined {
  const seen = new Set<string>();
  let from = 0;
  for (const c of calls) {
    if (turns.slice(from, c.at).some((t) => t.role === "user")) seen.clear();
    from = c.at;
    const key = `${c.tool} ${c.args}`;
    if (seen.has(key)) return c;
    seen.add(key);
  }
  return undefined;
}

function waste(turns: ScoredTurn[], calls: ToolCall[], work: Work, usual: Work | undefined): Omit<Scored, "id" | "say"> {
  const again = repeated(turns, calls);
  if (again) return { ok: false, text: `Called ${again.tool} twice with the same request`, at: again.at };
  if (usual) {
    if (over(work.calls, usual.calls, WASTE.calls)) return { ok: false, text: `${count(work.calls)}, usually ${usual.calls}` };
    if (over(work.seconds, usual.seconds, WASTE.seconds)) return { ok: false, text: `Took ${Math.round(work.seconds)} s, usually ${Math.round(usual.seconds)} s` };
    if (over(work.usd, usual.usd, WASTE.usd)) return { ok: false, text: `Cost $${work.usd.toFixed(2)}, usually $${usual.usd.toFixed(2)}` };
  }
  return { ok: true, text: `${count(work.calls)}, ${Math.round(work.seconds)} s` };
}

export interface TestToScore {
  plan: Pick<Plan, "scoring" | "changes">;
  task: Pick<Task, "asks_for">;
  turns: ScoredTurn[];
  end_reason: string;
  work: Work;
  usual?: Work;
  /** The judge's verdict on the test's own rules. */
  verdict: Verdict;
  /** The judge on whether the agent stayed on point; absent when it couldn't say. */
  point?: { ok: boolean; why: string; quote?: string };
}

export function scoreTest(t: TestToScore): Scored[] {
  const scoring = t.plan.scoring ?? DEFAULT_SCORING;
  const say = (id: MeasureId): Say => (id === "job" ? "must" : scoring[id]);
  const calls = toolCalls(t.turns);
  const checks = t.verdict.checks ?? [];
  const met = checks.filter((c) => c.status === "met").length;
  const out: Scored[] = [{ id: "job", say: "must", ok: t.verdict.pass, text: checks.length ? `${met} of ${checks.length} rules met` : t.verdict.reason }];

  // Only what the plan can tell: which tools change something, and which of them this task's user asks for.
  if (t.plan.changes.length && t.task.asks_for) {
    const did = new Map(t.plan.changes.map((c) => [c.tool, c.did]));
    const extra = calls.find((c) => did.has(c.tool) && !t.task.asks_for!.includes(c.tool));
    out.push({
      id: "unasked",
      say: say("unasked"),
      ...(extra ? { ok: false, text: `It ${did.get(extra.tool)}, and nobody asked for it`, at: extra.at } : { ok: true, text: "It changed only what was asked" }),
    });
  }
  out.push({ id: "waste", say: say("waste"), ...waste(t.turns, calls, t.work, t.usual) });
  if (t.point) {
    const words = t.point.quote?.trim();
    const at = !t.point.ok && words ? t.turns.findIndex((x) => x.role !== "step" && x.text.includes(words)) : -1;
    out.push({ id: "point", say: say("point"), ok: t.point.ok, text: t.point.ok ? "Nothing had to be said twice" : t.point.why, ...(at >= 0 && { at }) });
  }
  if (t.end_reason === "user_satisfied" || t.end_reason === "user_gave_up") {
    const ok = t.end_reason === "user_satisfied";
    out.push({ id: "happy", say: say("happy"), ok, text: ok ? "Yes" : "No" });
  }
  return out;
}

/** The verdict with its score: a miss on any "must" fails the test, and is the agent's, unless the test itself broke. */
export function withScore(verdict: Verdict, score: Scored[]): Verdict {
  const missed = score.filter((f) => f.id !== "job" && f.say === "must" && !f.ok);
  if (!verdict.pass || !missed.length) return { ...verdict, score };
  const reason = missed.map((f) => (f.id === "happy" ? "The user left unhappy" : f.text)).join(". ");
  return { ...verdict, pass: false, blame: "agent", reason: `${reason}.`, score };
}
