// The report at the end of a run. The words are the coding agent's: what the audit caught, what was wrong and is now fixed,
// what is left. Every number is worked out here from the run itself, so the page, the PDF and the pull request always
// say the same, and no figure can be made up.
import { z } from "zod";
import { MEASURES, type MeasureId, warnings } from "./measures.ts";
import type { WatchPair, WatchRound, WatchRun } from "./watch.ts";

const line = (max: number) => z.string().trim().min(3).max(max);

/** What the coding agent writes, in plain words for someone who has never seen the code. */
export const ReportWords = z.strictObject({
  /** The run in one sentence: the worst thing the agent did, and that it no longer does. */
  summary: line(240),
  /** What reading the code turned up before any test, most serious first. */
  caught: z.array(z.strictObject({ what: line(160), file: z.string().min(1).optional() })).max(6),
  fixed: z
    .array(
      z.strictObject({
        /** What is true now, as a title: "It never touches someone else's booking". */
        title: line(90),
        /** What the agent did before. */
        was: line(240),
        /** What was changed, and how that stops it. */
        now: line(240),
        /** The round whose results led to this fix. */
        round: z.number().int().positive(),
        /** The test that showed it. */
        test: z.strictObject({ task_id: z.string(), persona_id: z.string() }).optional(),
      }),
    )
    .max(8),
  /** What still needs someone: a test that fails, a warning worth fixing, a risk no test covers. */
  left: z.array(z.strictObject({ title: line(90), why: line(240) })).max(5),
});
export type ReportWords = z.infer<typeof ReportWords>;

interface Tally {
  ok: number;
  of: number;
}
export interface ReportFacts {
  agent: string;
  /** When the last round ended. */
  at?: string;
  rounds: Array<{ label: string; n: number; passed: number; of: number }>;
  first: Tally;
  last: Tally;
  conversations: number;
  users: Array<{ name: string; behaviour?: string }>;
  /** Tests that are the same every round, and new ones each round. */
  core: number;
  fresh: number;
  minutes: number;
  spent_usd: number;
  /** The agent's own cost for one conversation, over the tests in both rounds. */
  usd_per_conversation?: { before: number; after: number };
  goals: Array<{ text: string; first: Tally; last: Tally }>;
  measures: Array<{ id: MeasureId; name: string; first: Tally; last: Tally }>;
  /** Tests that passed in the last round with a warning. */
  warned: Array<{ title: string; warnings: string[] }>;
  pr?: { url: string; number: number };
}

const over = (p: WatchPair) => p.status === "done";
const tally = (pairs: WatchPair[], ok: (p: WatchPair) => boolean): Tally => ({ ok: pairs.filter(ok).length, of: pairs.length });
const mean = (n: number[]) => n.reduce((a, b) => a + b, 0) / n.length;

/** What one conversation costs the agent, on the same tests in two rounds. */
function perConversation(before: WatchRound, after: WatchRound): ReportFacts["usd_per_conversation"] {
  const was = new Map(before.pairs.filter((p) => p.kind === "core" && over(p) && p.costs?.agent).map((p) => [`${p.task_id} ${p.persona_id}`, p.costs!.agent!.usd]));
  const both = after.pairs
    .filter((p) => p.kind === "core" && over(p) && p.costs?.agent)
    .flatMap((p) => (was.has(`${p.task_id} ${p.persona_id}`) ? [{ before: was.get(`${p.task_id} ${p.persona_id}`)!, after: p.costs!.agent!.usd }] : []));
  return both.length ? { before: mean(both.map((b) => b.before)), after: mean(both.map((b) => b.after)) } : undefined;
}

/** Undefined until a round has finished: there is nothing to report before. */
export function reportFacts(run: WatchRun): ReportFacts | undefined {
  const ran = run.rounds.filter((r) => r.pairs.some(over));
  const tests = ran.filter((r) => !r.token_saving);
  const [first, last] = [tests.at(0), tests.at(-1)];
  if (!first || !last) return undefined;
  const passed = (r: WatchRound) => tally(r.pairs.filter(over), (p) => Boolean(p.pass));
  const title = new Map(run.tasks.map((t) => [t.id, t.title]));
  const goalsOf = new Map(run.tasks.map((t) => [t.id, t.goal_ids]));
  // A goal is held by the test's own rules; what every test is checked for is told apart, below.
  const held = (p: WatchPair) => p.score?.find((s) => s.id === "job")?.ok ?? Boolean(p.pass);
  const goal = (r: WatchRound, id: string) =>
    tally(
      r.pairs.filter((p) => over(p) && goalsOf.get(p.task_id)?.includes(id)),
      held,
    );
  const measure = (r: WatchRound, id: MeasureId): Tally => {
    const got = r.pairs.filter(over).flatMap((p) => p.score?.filter((s) => s.id === id) ?? []);
    return { ok: got.filter((s) => s.ok).length, of: got.length };
  };
  const ended = ran.at(-1)?.ended_at;
  const cost = perConversation(first, ran.at(-1)!);
  return {
    agent: run.agent ?? run.repo,
    ...(ended && { at: ended }),
    rounds: ran.map((r) => ({ label: r.token_saving ? "Cost check" : `Round ${r.n}`, n: r.n, passed: passed(r).ok, of: passed(r).of })),
    first: passed(first),
    last: passed(last),
    conversations: ran.reduce((n, r) => n + r.pairs.filter(over).length, 0),
    users: run.personas.map((p) => ({ name: p.name, ...(p.behaviour && { behaviour: p.behaviour }) })),
    core: last.pairs.filter((p) => p.kind === "core").length,
    fresh: last.pairs.filter((p) => p.kind === "fresh").length,
    minutes: ended ? Math.max(1, Math.round((Date.parse(ended) - Date.parse(first.started_at)) / 60_000)) : 0,
    spent_usd: run.budget.spent_usd,
    ...(cost && { usd_per_conversation: cost }),
    goals: run.goals.map((g) => ({ text: g.text, first: goal(first, g.id), last: goal(last, g.id) })),
    measures: (Object.keys(MEASURES) as MeasureId[]).map((id) => ({ id, name: MEASURES[id].name, first: measure(first, id), last: measure(last, id) })).filter((m) => m.last.of && m.first.of),
    warned: last.pairs.filter((p) => p.pass && warnings(p.score).length).map((p) => ({ title: title.get(p.task_id) ?? p.task_id, warnings: warnings(p.score).map((w) => w.text) })),
    ...(run.pr && { pr: run.pr }),
  };
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
export const usd = (n: number) => `$${n < 0.1 ? n.toFixed(3) : n.toFixed(2)}`;

/** "12 of 12 tests pass, up from 1". */
export function reportTitle(f: ReportFacts): string {
  const now = `${f.last.ok} of ${f.last.of} tests pass`;
  if (f.rounds.filter((r) => r.label !== "Cost check").length < 2) return now;
  const was = f.first.of === f.last.of ? `${f.first.ok}` : `${f.first.ok} of ${f.first.of}`;
  return f.last.ok > f.first.ok ? `${now}, up from ${was}` : f.last.ok < f.first.ok ? `${now}, down from ${was}` : `${now}, as before`;
}

/** How it was tested, one short line each. */
export function howTested(f: ReportFacts): Array<{ title: string; text: string }> {
  return [
    { title: plural(f.conversations, "conversation"), text: `Over ${plural(f.rounds.length, "round")}, ${f.minutes < 90 ? plural(f.minutes, "minute") : `${(f.minutes / 60).toFixed(1)} hours`}` },
    { title: plural(f.users.length, "simulated user"), text: f.users.map((u) => u.behaviour ?? u.name).join(", ") },
    { title: `${plural(f.core, "test")} every round`, text: f.fresh ? `Plus ${f.fresh} new ones each time` : "The same ones, so rounds compare" },
    { title: "A locked computer on Runta", text: "Nothing real was called, booked or paid" },
  ];
}

/** The report as Markdown: the pull request's text, and report.md. */
export function reportMarkdown(f: ReportFacts, w: ReportWords): string {
  const cell = (s: string) => s.replace(/\|/g, "\\|");
  const score = (t: Tally) => (t.of ? `${t.ok} of ${t.of}` : "–");
  const list = (rows: string[]) => rows.map((r) => `- ${r}`).join("\n");
  const parts = [
    `# ${reportTitle(f)}`,
    w.summary,
    w.caught.length && `## What the audit caught\n${list(w.caught.map((c) => `${c.what}${c.file ? ` (\`${c.file}\`)` : ""}`))}`,
    `## How it was tested\n${list(howTested(f).map((h) => `**${h.title}.** ${h.text}`))}`,
    `## What was tested\n| | First round | Last round |\n|---|---|---|\n${f.goals.map((g) => `| ${cell(g.text)} | ${score(g.first)} | ${score(g.last)} |`).join("\n")}`,
    w.fixed.length && `## What was fixed\n${w.fixed.map((x) => `### ${x.title}\n- **Before:** ${x.was}\n- **Now:** ${x.now}`).join("\n\n")}`,
    `## How it improved\n| | Passed |\n|---|---|\n${f.rounds.map((r) => `| ${r.label} | ${r.passed} of ${r.of} |`).join("\n")}`,
    f.measures.length && `| Every test | First round | Last round |\n|---|---|---|\n${f.measures.map((m) => `| ${m.name} | ${score(m.first)} | ${score(m.last)} |`).join("\n")}`,
    f.usd_per_conversation && `One conversation costs ${usd(f.usd_per_conversation.after)}; in the first round it cost ${usd(f.usd_per_conversation.before)}.`,
    w.left.length && `## Still worth doing\n${list(w.left.map((l) => `**${l.title}.** ${l.why}`))}`,
  ];
  return `${parts.filter(Boolean).join("\n\n")}\n`;
}

/** What in the words doesn't match the run: a round that didn't happen, a test that isn't in it. */
export function wordsProblems(run: WatchRun, w: ReportWords): string[] {
  return w.fixed.flatMap((x) => {
    const r = run.rounds.find((y) => y.n === x.round);
    if (!r) return [`fixed "${x.title}": there was no round ${x.round}`];
    if (x.test && !r.pairs.some((p) => p.task_id === x.test!.task_id && p.persona_id === x.test!.persona_id))
      return [`fixed "${x.title}": round ${x.round} has no test ${x.test.task_id} with ${x.test.persona_id}`];
    return [];
  });
}
