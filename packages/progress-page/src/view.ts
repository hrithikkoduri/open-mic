// What the watch page shows at one moment. Pure: the run and a time in, everything on screen out, so a recorded
// replay (any moment) and a live run (now) draw through the same code.
import type { ClaudeEvent, Scored, WatchCommit, WatchPair, WatchRun, WatchTurn, Where } from "@open-mic/core";

export const ms = (iso?: string) => (iso ? Date.parse(iso) : Number.NaN);

/** How a simulated user comes across; it picks the face. */
export type Mood = "calm" | "curt" | "anxious" | "pushy" | "plain";

export interface Person {
  name: string;
  first: string;
  mood: Mood;
  /** The behaviour they play: "Curt and impatient". */
  behaviour: string;
}

/** "broken": the test could not run (something on our side, or the LLM provider). Not a result, so never a failure. */
export type PairStatus = "queued" | "live" | "judging" | "passed" | "failed" | "broken";

export interface PairView {
  key: string;
  round: number;
  index: number;
  pair: WatchPair;
  status: PairStatus;
  /** The turns that have happened so far. */
  turns: WatchTurn[];
  person: Person;
  title: string;
}

export interface RoundView {
  n: number;
  label: string;
  short: string;
  tokenSaving: boolean;
  running: boolean;
  pairs: PairView[];
  passed: number;
  failed: number;
  /** Tests that could not run. */
  broken: number;
  /** The token-saving check's first step, while it is going: the agent's last requests sent again, saving off then on. */
  measuring?: { pass: "off" | "on"; requests: number };
  done: number;
  usd: number;
}

/** What a run is doing before its first round, by stage. */
const BEFORE_ROUNDS = ["Reading your agent", "Planning", "Setting up"];

export const STAGES = ["Audit", "Plan", "Runta", "Rounds", "Pull request"] as const;

export interface Phase {
  key: "setup" | "round" | "fixing" | "wrap" | "done";
  label: string;
}

export interface Snapshot {
  now: number;
  rounds: RoundView[];
  /** The latest round that has started. */
  current?: RoundView;
  /** The test talking (or being judged) right now. */
  live?: PairView;
  /** The most recent test to start. */
  latest?: PairView;
  events: ClaudeEvent[];
  status?: { now: string; why?: string; at: string };
  where: Where;
  commits: WatchCommit[];
  /** Fixes to a test itself (never to what it checks), each with its reason. */
  testFixes: NonNullable<WatchRun["test_fixes"]>;
  /** Files Claude Code has written since the last commit. */
  drafts: string[];
  spent: number;
  pr?: { url: string; number: number };
  phase: Phase;
  stage: number;
}

/** Facts about a run that don't change with the clock, worked out once. */
export interface Model {
  run: WatchRun;
  person(taskId: string, personaId: string): Person;
  title(taskId: string): string;
  planAt: number;
  runtaAt: number;
  prAt: number;
}

const moodOf = (id: string, name: string): Mood => {
  const s = `${id} ${name}`.toLowerCase();
  if (/anxious|worr|nervous|vague|confus/.test(s)) return "anxious";
  if (/curt|impatient|angry|rude|blunt/.test(s)) return "curt";
  if (/pushy|insist|negotiat|demand|entitled/.test(s)) return "pushy";
  if (/calm|polite|precise|friendly|patient/.test(s)) return "calm";
  return "plain";
};

/** What the app itself types to start the coding agent; after the colon of a question come the user's own words. */
const APP_SAYS =
  /^(?:Start Open Mic$|Open Mic: (?:audit my agent$|pick up my agent's audit from open-mic\.dev$|carry on with the \S+ playground$|test findings? \d+(?:, \d+)* of the audit|make my agent cost less, from the audit|the \S+ playground is finished))/;
const ASKS = /^Open Mic: a question about my agent, for its audit:\s*/;

/** The conversation as people had it: without what the app typed for the user, the filler Claude Code logs after a stop, and the move to Runta told again when its log is condensed. */
export const spoken = (events: ClaudeEvent[]): ClaudeEvent[] => {
  const moved = events.find((e) => e.kind === "moved");
  return events.flatMap((e): ClaudeEvent[] => {
    if (e.kind === "moved") return e === moved ? [e] : [];
    if (e.kind === "say") return e.text === "No response requested." ? [] : [e];
    if (e.kind !== "user") return [e];
    return APP_SAYS.test(e.text) ? [] : [{ ...e, text: e.text.replace(ASKS, "") }];
  });
};

export function prepare(run: WatchRun): Model {
  // A task's opening starts with who is calling: "Taylor Lee, on today's flight…".
  const nameOf = (taskId: string) => /^([A-Z][\w'-]+(?: [A-Z][\w'-]+)+),/.exec(run.tasks.find((t) => t.id === taskId)?.opening ?? "")?.[1];
  const toolAt = (tool: string) => ms(run.claude.find((e) => e.kind === "tool" && e.tool === tool)?.at);
  const pr = run.pr;
  const prEvent = pr && run.claude.find((e) => (e.kind === "status" && /\bPR opened\b/i.test(e.now)) || (e.kind === "say" && e.text.includes(pr.url)));
  return {
    run,
    person(taskId, personaId) {
      const persona = run.personas.find((p) => p.id === personaId);
      if (persona?.behaviour) return { name: persona.name, first: persona.name.split(" ")[0], mood: moodOf(personaId, persona.behaviour), behaviour: persona.behaviour };
      // An older plan: the persona is only a behaviour, and the task's opening says who is calling.
      const name = nameOf(taskId) ?? persona?.name ?? personaId;
      return { name, first: name.split(" ")[0], mood: moodOf(personaId, persona?.name ?? ""), behaviour: persona?.name ?? personaId };
    },
    title: (taskId) => run.tasks.find((t) => t.id === taskId)?.title ?? taskId,
    planAt: toolAt("start_playground"),
    runtaAt: toolAt("setup_playground_computer"),
    prAt: prEvent ? ms(prEvent.at) : ms(run.claude.at(-1)?.at),
  };
}

export function snapshot(model: Model, now: number): Snapshot {
  const { run } = model;
  const live = !run.recorded;
  // A recording shows what had happened by `now`. A live run is all of it, whatever the viewer's clock says.
  const liveStatus = (pair: WatchPair): PairStatus => (pair.status === "running" ? "live" : pair.status === "done" ? (pair.pass ? "passed" : "failed") : pair.status === "error" ? "broken" : "queued");
  const seen = (iso?: string) => {
    if (live) return true;
    const t = ms(iso);
    return Number.isFinite(t) && t <= now;
  };

  const rounds = run.rounds
    .filter((r) => seen(r.started_at))
    .map((r): RoundView => {
      const pairs = r.pairs.map((pair, index): PairView => {
        const turns = pair.turns.filter((t) => seen(t.at));
        const status: PairStatus = live
          ? liveStatus(pair)
          : pair.status === "error"
            ? seen(r.ended_at)
              ? "broken"
              : "queued"
            : !seen(pair.started_at)
              ? "queued"
              : seen(pair.ended_at)
                ? pair.pass
                  ? "passed"
                  : "failed"
                : pair.turns.length > 0 && turns.length === pair.turns.length
                  ? "judging"
                  : "live";
        return { key: `${r.n}:${index}`, round: r.n, index, pair, status, turns, person: model.person(pair.task_id, pair.persona_id), title: model.title(pair.task_id) };
      });
      const running = live ? r.status === "running" : !seen(r.ended_at);
      const finished = pairs.filter((p) => p.status === "passed" || p.status === "failed" || p.status === "broken");
      return {
        n: r.n,
        // The last round: the core tests once more after the token fixes; with Runta's own saving measured too when the plan asks.
        label: r.token_saving ? (r.runta_saving ? "Token-saving check" : "Token round") : `Round ${r.n}`,
        short: r.token_saving ? (r.runta_saving ? "Saving" : "Tokens") : `R${r.n}`,
        tokenSaving: Boolean(r.token_saving),
        running,
        pairs,
        passed: pairs.filter((p) => p.status === "passed").length,
        failed: pairs.filter((p) => p.status === "failed").length,
        broken: pairs.filter((p) => p.status === "broken").length,
        ...(live && running && r.measuring && { measuring: r.measuring }),
        done: finished.length,
        usd: running && !live ? finished.reduce((sum, p) => sum + (p.pair.usd ?? 0), 0) : r.usd,
      };
    });

  const events = spoken(run.claude).filter((e) => seen(e.at));
  const commits = run.commits.filter((c) => seen(c.at));
  const lastCommit = commits.length ? ms(commits[commits.length - 1].at) : Number.NEGATIVE_INFINITY;
  // Open Mic's own files are never committed, so they are never waiting to be.
  const drafts = [...new Set(events.flatMap((e) => (e.kind === "tool" && e.file && ms(e.at) > lastCommit && !isPlaygroundFile(e.file) ? [e.file] : [])))];
  const lastStatus = events.findLast((e) => e.kind === "status");
  const started = rounds.flatMap((r) => r.pairs).filter((p) => p.status !== "queued");
  const current = rounds.at(-1);
  const pr = run.pr && (live || now >= model.prAt) ? run.pr : undefined;

  const stage = pr ? 4 : rounds.length ? 3 : model.runtaAt <= now ? 2 : model.planAt <= now ? 1 : 0;
  const phase: Phase = pr
    ? { key: "done", label: "Done" }
    : !current
      ? { key: "setup", label: BEFORE_ROUNDS[stage] ?? "Setting up" }
      : current.running
        ? { key: "round", label: `${current.label} · testing` }
        : current.failed
          ? { key: "fixing", label: `Fixing what failed in ${current.label.toLowerCase()}` }
          : { key: "wrap", label: "Wrapping up" };

  return {
    now,
    rounds,
    current,
    live: started.findLast((p) => p.status === "live" || p.status === "judging"),
    latest: started.at(-1),
    events,
    status: lastStatus?.kind === "status" ? { now: lastStatus.now, why: lastStatus.why, at: lastStatus.at } : undefined,
    where: events.at(-1)?.where ?? "laptop",
    commits,
    testFixes: (run.test_fixes ?? []).filter((f) => seen(f.at)),
    drafts,
    spent: run.recorded ? rounds.reduce((sum, r) => sum + r.usd, 0) : run.budget.spent_usd,
    pr,
    phase,
    stage,
  };
}

/**
 * Text as it is being written: the part that has appeared `now`, for something that started at `at`. Markdown marks
 * left open by the cut are closed, so half a bold phrase never shows its asterisks.
 */
export function reveal(text: string, at: number, now: number, msPerChar = 14, maxMs = 1600): string {
  const total = Math.min(maxMs, text.length * msPerChar);
  if (!(now - at < total)) return text;
  return closeMarks(text.slice(0, Math.max(1, Math.floor((text.length * (now - at)) / total))));
}

/** The start of a text with the markdown marks its cut left open closed again. */
export function closeMarks(cut: string): string {
  if ((cut.match(/\*\*/g)?.length ?? 0) % 2) cut = `${cut.replace(/\*$/, "")}**`;
  if ((cut.match(/`/g)?.length ?? 0) % 2) cut += "`";
  return cut;
}

/**
 * Where a text can be cut while it writes itself in: after each word, and for a table row or a line of fenced code
 * only after the whole line, so a table never grows cell by cell.
 */
export function wordStops(text: string): number[] {
  const out: number[] = [];
  let at = 0;
  let fenced = false;
  for (const line of text.split("\n")) {
    const end = Math.min(text.length, at + line.length + 1);
    const fence = line.startsWith("```");
    if (fence || fenced || /^\s*\|/.test(line)) {
      if (line.trim()) out.push(end);
    } else for (const m of line.matchAll(/\S+\s*/g)) out.push(at + m.index + m[0].length);
    if (fence) fenced = !fenced;
    at = end;
  }
  if (out.length) out[out.length - 1] = text.length;
  return out;
}

/** Which test a page that follows the run is showing, and since when that test has been over. */
export interface Follow {
  key?: string;
  /** It was still going when the page last looked. */
  going?: boolean;
  /** When the page saw it end (ms). */
  endedAt?: number;
}

/** How long a test that just ended stays on screen, so its verdict can be read, before the page moves on. */
export const HOLD_MS = 9000;

/**
 * The test to show next. A test that is going stays until it is over; one the page watched end stays `holdMs` longer;
 * then the page moves to `lead`, the test the run is on now.
 */
export function follow(prev: Follow, pairs: PairView[], lead: PairView | undefined, at: number, holdMs = HOLD_MS): Follow {
  const going = (p?: PairView) => p?.status === "live" || p?.status === "judging";
  const cur = pairs.find((p) => p.key === prev.key);
  if (cur && going(cur)) return prev.going ? prev : { key: cur.key, going: true };
  if (cur && prev.going) return { key: cur.key, endedAt: at };
  if (cur && prev.endedAt !== undefined && at - prev.endedAt < holdMs) return prev;
  if (cur && (!lead || lead.key === cur.key)) return prev;
  return lead ? { key: lead.key, going: going(lead) } : {};
}

export const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
export const money = (usd: number) => `$${usd.toFixed(2)}`;

/** A file Open Mic wrote for itself, as opposed to the user's agent code. Runs from before 0.1.76 committed these. */
export const isPlaygroundFile = (path: string) => /^\.open-mic\/|^open-mic\.yaml$|^OPEN_MIC_REPORT\.md$|^\.gitignore$/.test(path);

const TOKEN_FIXES = /\btokens after round \d+:\s*/;
export const commitTitle = (c: WatchCommit) => (TOKEN_FIXES.test(c.subject) ? "Token fixes" : c.round ? `Round ${c.round} fixes` : c.subject);
export const commitBody = (c: WatchCommit) => (TOKEN_FIXES.test(c.subject) ? c.subject.replace(/^.*?\btokens after round \d+:\s*/, "") : c.round ? c.subject.replace(/^.*?\bround \d+:\s*/, "") : "");
export const commitTotals = (c: WatchCommit) => c.files.reduce((t, f) => ({ added: t.added + f.added, removed: t.removed + f.removed }), { added: 0, removed: 0 });

/** How a test did on every measure. A run from before there were measures has its verdict, and how the user left. */
export function scoreOf(pair: WatchPair): Scored[] {
  if (pair.score) return pair.score;
  const left = pair.end_reason === "user_satisfied" || pair.end_reason === "user_gave_up";
  return [
    { id: "job", say: "must", ok: Boolean(pair.pass), text: pair.reason ?? "" },
    ...(left ? [{ id: "happy" as const, say: "show" as const, ok: pair.end_reason === "user_satisfied", text: pair.end_reason === "user_satisfied" ? "Yes" : "No" }] : []),
  ];
}
