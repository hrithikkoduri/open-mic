// What the watch page shows (SPEC §5.6): one run as data. The live page (the progress server) and a recorded replay
// build it with the same functions, so they can't drift apart. Pure: text in, data out.
//   claudeEvents  Claude Code's session log (jsonl) → what it said, did and edited, in order
//   parsePatch    `git show --patch` → the files a commit changed, with their diffs
//   redact        strips the progress link's secret token from anything that is shown or saved
//   assembleRun   the plan, the state and those three → the whole run
import type { MeasureId, Say, Scored } from "./measures.ts";
import { type Plan, playersOn } from "./plan.ts";
import type { ReportWords } from "./run-report.ts";
import type { PlaygroundState } from "./results.ts";
import { playedBy } from "./sampling.ts";
export * from "./run-report.ts";
export { DEFAULT_SCORING, MEASURES, warnings, type MeasureId, type Say, type Scored, type Scoring } from "./measures.ts";

export interface WatchTurn {
  role: "user" | "agent" | "step";
  text: string;
  at: string;
}

/** One call the agent made to an outside service during a test, and how the simulated service answered. */
export interface WatchServiceCall {
  service: string;
  method: string;
  path: string;
  status: number;
  answered_by: string;
  /** The failure made on purpose for this call, when there was one. */
  fault?: string;
  at: string;
  /** The request's body and the reply, cut short. */
  asked?: string;
  answered?: string;
}

/** Token waste found in a round's requests: what the token_findings tool keeps. */
export interface TokenFindings {
  round: number;
  at: string;
  conversations: number;
  calls_per_conversation: number;
  opening_tokens: number;
  cached_share?: number;
  instruction_tokens?: number;
  tools?: Array<{ name: string; tokens: number; calls: number }>;
  findings: Array<{ kind: string; title: string; evidence: string[]; tokens_per_conversation: number }>;
}

/** What one party spent in a test: tokens sent fresh, read from the cache, written to it, tokens back, and the cost. */
export interface WatchCost {
  input: number;
  cached: number;
  cache_write: number;
  output: number;
  usd: number;
}

export interface WatchPair {
  task_id: string;
  persona_id: string;
  kind: "core" | "fresh";
  status: string;
  pass?: boolean;
  blame?: string;
  reason?: string;
  evidence?: string[];
  started_at?: string;
  ended_at?: string;
  end_reason?: string;
  usd?: number;
  /** Who spent it: the user's agent, and the three parties that only exist in a test. Known once the test has finished. */
  costs?: Partial<Record<"agent" | "simulated_user" | "fake_service" | "judge", WatchCost>>;
  turns: WatchTurn[];
  /** The judge's answer for each success criterion. untestable: the test itself made it impossible to judge. */
  checks?: Array<{ rule: string; status: "met" | "not_met" | "untestable"; why: string }>;
  /** How it did on every measure. Absent in a run from before there were measures. */
  score?: Scored[];
  /** What was wrong with the test itself, when something was. */
  test_problem?: string;
  /** Known once the conversation is over. */
  services?: WatchServiceCall[];
}

export interface WatchRound {
  n: number;
  status: string;
  token_saving?: boolean;
  /** The token round also measured Runta's own token saving and ran with it on. */
  runta_saving?: boolean;
  started_at: string;
  ended_at?: string;
  commit?: string;
  core_pass_rate?: number;
  fresh_pass_rate?: number;
  usd: number;
  /** The token-saving check's measurement: the agent's requests sent again with Runta's token saving off, then on. */
  replay?: { calls: number; input_tokens: { off: number; on: number }; input_usd: { off: number; on: number } };
  /** The token-saving check is sending the agent's last requests again (saving off, then on); no test runs meanwhile. */
  measuring?: { pass: "off" | "on"; requests: number };
  pairs: WatchPair[];
}

/** Where Claude Code was when it did something: the laptop, or (after the move) the playground computer. */
export type Where = "laptop" | "playground";

export type ClaudeEvent =
  | { at: string; where: Where; kind: "say"; text: string }
  | { at: string; where: Where; kind: "status"; now: string; why?: string }
  | { at: string; where: Where; kind: "user"; text: string }
  | { at: string; where: Where; kind: "moved" }
  | {
      at: string;
      where: Where;
      kind: "tool";
      tool: string;
      title: string;
      detail?: string;
      file?: string;
      added?: number;
      removed?: number;
      diff?: string;
      /** An "Ask" (AskUserQuestion): the choices offered for its first question, and what the user answered once they did. */
      options?: string[];
      answer?: string;
    };

export interface WatchFile {
  path: string;
  status: "A" | "M" | "D";
  added: number;
  removed: number;
  patch: string;
}

export interface WatchCommit {
  sha: string;
  at: string;
  subject: string;
  /** The round whose fixes it holds, when its subject says so. */
  round?: number;
  files: WatchFile[];
}

/** What is happening now and why (activity.ts keeps it in a file). */
export interface Activity {
  /** What is happening, in a few plain words: "Installing your agent on its Runta computer". */
  now: string;
  /** Why, in one short line: "it runs locked down, with only its LLM reachable". */
  why?: string;
  /** A page the user must open now (connecting GitHub): the panel puts it under YOUR MOVE, so a condensed message can't hide it. */
  link?: { text: string; url: string };
  /** A multi-step job (setting up a computer): each step, its reason, when it began, and whether it is done. */
  steps?: Array<{ label: string; why?: string; at?: string; done: boolean }>;
  at: string;
}

/** One part the coding agent running behind played (behind.ts). No `ms` yet: it is on it now. */
export interface BehindNote {
  id: string;
  at: string;
  part: "user" | "service" | "judge";
  /** The simulated user's id (for the judge, whose conversation it read), or the service's name. */
  who: string;
  /** For a service: what was asked of it. */
  what?: string;
  task_id?: string;
  ms?: number;
  said?: string;
  /** The judge: whether the agent passed. */
  pass?: boolean;
  error?: string;
}

export interface WatchRun {
  playground: string;
  repo: string;
  /** What the agent under test is called: its name in the audit, else the repo's folder. */
  agent?: string;
  branch: string;
  goals: Array<{ id: string; text: string }>;
  tasks: Array<{ id: string; title: string; goal_ids: string[]; opening?: string }>;
  /** The simulated users: `name` is the person's own name when `behaviour` is set. */
  personas: Array<{ id: string; name: string; behaviour?: string; tone?: string; voice?: string }>;
  /** Which persona plays each task in its core pair. */
  played: Record<string, string>;
  /** The user's coding agent plays the simulated users, the services and the judge: they cost nothing here. */
  played_free?: boolean;
  /** What it did as them, oldest first. */
  behind?: BehindNote[];
  /** What every test is scored on, and what a miss does. */
  scoring?: Array<{ id: MeasureId; say: Say }>;
  target: number;
  budget: { limit_usd: number; spent_usd: number };
  rounds: WatchRound[];
  claude: ClaudeEvent[];
  commits: WatchCommit[];
  /** The token waste found in the last test round's real requests, before the token fixes. */
  token_findings?: TokenFindings;
  /** Changes to how tests are delivered, made between rounds to fix a bug in a test, each with its reason. */
  test_fixes?: Array<{ round: number; at: string; what: string[]; why: string }>;
  pr?: { url: string; number: number };
  /** What a long job (setting up a computer) is on now, step by step. */
  activity?: Activity;
  /** What the coding agent wrote about the run, once it is over (run-report.ts works out the numbers beside it). */
  report?: ReportWords;
  /** A finished run saved for replay (the hosted demo), not a live one. */
  recorded?: boolean;
}

/** The progress link's token must never be shown or saved (`?t=…` loses its value), and a home folder shows as `~/`. */
export const redact = (text: string) => text.replace(/([?&]t=)[A-Za-z0-9_-]{10,}/g, "$1[hidden]").replace(/\/(?:Users|home)\/[^/\s"'`]+\//g, "~/");

const PLAYGROUND_TOOL = /^mcp__.*open-mic__(.+)$/;
const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const lines = (s: string) => (s ? s.split("\n").length : 0);
/** A path as the user knows it: inside the repo, without the folder the computer keeps it in. */
const repoPath = (p: string) => p.replace(/^\/(?:Users\/[^/]+\/[^/]+|work)\/[^/]+\//, "");

/** A small diff of one edit, from the tool's own old and new text. */
function editDiff(oldText: string, newText: string, max = 40): string {
  const out = [...oldText.split("\n").map((l) => `-${l}`), ...newText.split("\n").map((l) => `+${l}`)];
  return (out.length > max ? [...out.slice(0, max), `… ${out.length - max} more lines`] : out).join("\n");
}

type Input = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** What an Open Mic tool call means, in plain words. Undefined: not worth a line (lookups, repeated polls). */
function playgroundTool(name: string, input: Input): { title: string; detail?: string } | undefined {
  const round = input.round as number | undefined;
  switch (name) {
    case "welcome":
    case "show_move":
    case "wait_for_user":
    case "rounds_guide":
      return undefined;
    case "scan_repo":
      return { title: "Scanned the repo for leaked keys and outside hosts" };
    case "save_audit":
      return { title: "Saved the audit" };
    case "add_finding":
      return { title: "Added a finding to the audit" };
    case "start_playground":
      return { title: `Started the playground ${str(input.name)}`, detail: str(input.goal) || undefined };
    case "check_plan":
      return { title: "Checked the plan" };
    case "check_key":
      return { title: "Checked the sign-in and keys" };
    case "setup_playground_computer":
      return { title: "Set up the playground computer on Runta" };
    case "setup_agent_computer":
      return { title: "Installed your agent on its own locked-down computer" };
    case "try_pair":
      return { title: "Checked it can talk to your agent", detail: (input.lines as string[] | undefined)?.join(" · ") };
    case "run_pair":
      return { title: "Ran one full test conversation", detail: `${str(input.task_id)} · ${str(input.persona_id)}` };
    case "start_round":
      return { title: input.token_saving ? "Started the token-saving check" : `Started round ${round}` };
    case "round_status":
      return { title: `Watching round ${round ?? ""}`.trim() };
    case "get_result":
      return { title: "Read a failed conversation", detail: `${str(input.task_id)} · ${str(input.persona_id)}` };
    case "commit_round":
      return { title: `Committed round ${round}'s fixes`, detail: str(input.message) || undefined };
    case "write_report":
      return { title: "Wrote the report" };
    case "shutdown_computers":
      return { title: "Shut the agent's computer down" };
    default:
      return { title: name.replace(/_/g, " ") };
  }
}

/**
 * Claude Code's session log as the things worth watching: what it said, the status it reported, what the user typed,
 * each edit (with a small diff), each command, and each Open Mic step in plain words. Repeated polls collapse
 * to one line. The log carries the laptop's part too; everything after the hand-off prompt happened on the playground
 * computer.
 */
export function claudeEvents(jsonl: string): ClaudeEvent[] {
  const out: ClaudeEvent[] = [];
  let where: Where = "laptop";
  /** Questions asked and not answered yet, by the tool call's id. */
  const asked = new Map<string, Extract<ClaudeEvent, { kind: "tool" }>>();
  const push = (e: ClaudeEvent) => {
    const last = out.at(-1);
    if (e.kind === "tool" && last?.kind === "tool" && last.title === e.title && !e.diff) return; // a repeated poll
    out.push(e);
  };
  for (const line of jsonl.split("\n")) {
    if (!line.trim()) continue;
    let row: { type?: string; timestamp?: string; isSidechain?: boolean; message?: { content?: unknown } };
    try {
      row = JSON.parse(line);
    } catch {
      continue; // a line still being written
    }
    const at = row.timestamp;
    if (!at || row.isSidechain) continue;
    const content = row.message?.content;
    if (row.type === "user" && typeof content === "string") {
      if (/setup_playground_computer finished\. You are now Claude Code on the playground computer/.test(content)) {
        where = "playground";
        push({ at, where, kind: "moved" });
      } else if (!content.startsWith("<") && content.trim()) push({ at, where, kind: "user", text: redact(short(content.trim(), 400)) });
      continue;
    }
    if (row.type === "user" && Array.isArray(content)) {
      // The answer to a question comes back as that tool call's result.
      for (const block of content as Array<{ type: string; tool_use_id?: string; content?: unknown }>) {
        const ask = block.type === "tool_result" && block.tool_use_id ? asked.get(block.tool_use_id) : undefined;
        if (!ask) continue;
        const text = typeof block.content === "string" ? block.content : ((block.content as Array<{ text?: string }> | undefined)?.map((c) => c.text ?? "").join(" ") ?? "");
        ask.answer = redact(short(text.trim(), 300)) || "answered";
        asked.delete(block.tool_use_id!);
      }
      continue;
    }
    if (row.type !== "assistant" || !Array.isArray(content)) continue;
    for (const block of content as Array<{ type: string; id?: string; text?: string; name?: string; input?: Input }>) {
      if (block.type === "text" && block.text?.trim()) push({ at, where, kind: "say", text: redact(block.text.trim()) });
      if (block.type !== "tool_use" || !block.name) continue;
      const input = block.input ?? {};
      const own = PLAYGROUND_TOOL.exec(block.name)?.[1];
      if (own === "show_status") push({ at, where, kind: "status", now: str(input.now), ...(str(input.why) && { why: str(input.why) }) });
      else if (own) {
        const t = playgroundTool(own, input);
        if (t) push({ at, where, kind: "tool", tool: own, title: t.title, ...(t.detail && { detail: redact(short(t.detail, 300)) }) });
      } else if (block.name === "Edit" || block.name === "MultiEdit") {
        const file = repoPath(str(input.file_path));
        const [o, n] = [str(input.old_string), str(input.new_string)];
        push({ at, where, kind: "tool", tool: "Edit", title: `Edited ${file}`, file, added: lines(n), removed: lines(o), diff: redact(editDiff(o, n)) });
      } else if (block.name === "Write") {
        const file = repoPath(str(input.file_path));
        const body = str(input.content);
        push({ at, where, kind: "tool", tool: "Write", title: `Wrote ${file}`, file, added: lines(body), removed: 0, diff: redact(editDiff("", body, 24).replace(/^-\n?/, "")) });
      } else if (block.name === "Bash") push({ at, where, kind: "tool", tool: "Bash", title: str(input.description) || short(str(input.command), 70), detail: redact(short(str(input.command), 400)) });
      else if (block.name === "AskUserQuestion") {
        const first = (input.questions as Array<{ question: string; options?: Array<{ label?: string }> }> | undefined)?.[0];
        if (first?.question) {
          const options = (first.options ?? []).flatMap((o) => (o.label ? [o.label] : []));
          const ask: Extract<ClaudeEvent, { kind: "tool" }> = { at, where, kind: "tool", tool: "Ask", title: `Asked you: ${first.question}`, ...(options.length && { options }) };
          push(ask);
          if (block.id) asked.set(block.id, ask);
        }
      }
    }
  }
  return out;
}

/** `git show --format= --patch <commit>` → each file it changed, with its own diff. */
export function parsePatch(patch: string): WatchFile[] {
  const files: WatchFile[] = [];
  for (const part of patch.split(/^diff --git /m).slice(1)) {
    const path = /^a\/(.+?) b\/(.+)$/m.exec(part.split("\n")[0])?.[2] ?? "";
    const body = part.slice(part.indexOf("\n") + 1);
    const hunks = body.slice(Math.max(0, body.indexOf("@@")));
    const rows = hunks.split("\n");
    files.push({
      path,
      status: /^new file mode/m.test(body) ? "A" : /^deleted file mode/m.test(body) ? "D" : "M",
      added: rows.filter((l) => l.startsWith("+") && !l.startsWith("+++")).length,
      removed: rows.filter((l) => l.startsWith("-") && !l.startsWith("---")).length,
      patch: redact(hunks),
    });
  }
  return files;
}

/** The round a commit's subject names: "open-mic <playground> round 2: …". */
export const commitRound = (subject: string): number | undefined => {
  const m = /\bround (\d+):/.exec(subject);
  return m ? Number(m[1]) : undefined;
};

/** What a pair's own file holds that the page shows: the finished run, or just the turns so far while it runs. */
export interface WatchPairFile {
  turns?: WatchTurn[];
  verdict?: { evidence?: string[]; checks?: Array<{ rule: string; status: "met" | "not_met" | "untestable"; why: string }>; score?: Scored[]; test_problem?: string };
  started_at?: string;
  ended_at?: string;
  end_reason?: string;
  costs?: Record<string, { usd: number; input?: number; cache_read?: number; cache_write_5m?: number; cache_write_1h?: number; output?: number }>;
  service_calls?: WatchServiceCall[];
}

export interface WatchSources {
  playground: string;
  /** The repo's folder name. */
  repo: string;
  agent?: string;
  activity?: Activity;
  behind?: BehindNote[];
  branch: string;
  plan: Plan;
  state: PlaygroundState;
  /** A pair's file, when it has one yet. */
  pairFile(round: number, taskId: string, personaId: string): WatchPairFile | undefined;
  /** Claude Code's session log (jsonl); empty when there is none. */
  claudeLog: string;
  commits: WatchCommit[];
  testFixes?: Array<{ round: number; at: string; what: string[]; why: string }>;
  tokenFindings?: TokenFindings;
  report?: ReportWords;
  recorded?: boolean;
}

const PR_URL = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+/;

const costOf = (c: NonNullable<WatchPairFile["costs"]>[string]): WatchCost => ({
  input: c.input ?? 0,
  cached: c.cache_read ?? 0,
  cache_write: (c.cache_write_5m ?? 0) + (c.cache_write_1h ?? 0),
  output: c.output ?? 0,
  usd: c.usd,
});

/** The measures this plan's tests are scored on, in the order they are shown. An agent that changes nothing isn't scored on changing too much. */
export const scoringOf = (plan: Pick<Plan, "scoring" | "changes">): Array<{ id: MeasureId; say: Say }> => [
  { id: "job", say: "must" },
  ...(plan.changes.length ? [{ id: "unasked" as const, say: plan.scoring.unasked }] : []),
  { id: "waste", say: plan.scoring.waste },
  { id: "point", say: plan.scoring.point },
  { id: "happy", say: plan.scoring.happy },
];

/** One run as the watch page shows it. The live server and a saved recording both build it here. */
export function assembleRun(src: WatchSources): WatchRun {
  const { plan, state } = src;
  const claude = claudeEvents(src.claudeLog);
  const prUrl = claude.flatMap((e) => (e.kind === "say" ? (e.text.match(PR_URL) ?? []) : [])).at(-1);
  return {
    playground: src.playground,
    repo: src.repo,
    ...(src.agent && { agent: src.agent }),
    branch: src.branch,
    goals: plan.goals,
    tasks: plan.tasks.map((t) => ({ id: t.id, title: t.title, goal_ids: t.goal_ids, opening: t.opening })),
    personas: plan.personas.map((p) => ({ id: p.id, name: p.name, ...(p.behaviour && { behaviour: p.behaviour }), tone: p.tone, voice: p.voice })),
    played: playedBy(plan),
    ...(playersOn(plan) === "coding_agent" && { played_free: true }),
    scoring: scoringOf(plan),
    target: plan.target_pass_rate,
    budget: { limit_usd: plan.budget_usd, spent_usd: state.budget.spent_usd },
    rounds: state.rounds.map((r) => ({
      n: r.n,
      status: r.status,
      ...(r.token_saving && { token_saving: true }),
      ...(r.runta_saving && { runta_saving: true }),
      started_at: r.started_at,
      ended_at: r.ended_at,
      commit: r.commit,
      core_pass_rate: r.core_pass_rate,
      fresh_pass_rate: r.fresh_pass_rate,
      usd: r.usd,
      ...(r.status === "running" && r.measuring && { measuring: r.measuring }),
      ...(r.replay && { replay: { calls: r.replay.calls, input_tokens: r.replay.input_tokens, input_usd: r.replay.input_usd } }),
      pairs: r.pairs.map((p): WatchPair => {
        const file = src.pairFile(r.n, p.task_id, p.persona_id);
        const reason = p.reason ?? p.error;
        return {
          task_id: p.task_id,
          persona_id: p.persona_id,
          kind: p.kind,
          status: p.status,
          pass: p.pass,
          blame: p.blame,
          reason: reason && redact(reason),
          evidence: file?.verdict?.evidence?.map(redact),
          ...(file?.verdict?.checks?.length && { checks: file.verdict.checks.map((c) => ({ rule: redact(c.rule), status: c.status, why: redact(c.why) })) }),
          ...(file?.verdict?.score?.length && { score: file.verdict.score.map((f) => ({ ...f, text: redact(f.text) })) }),
          ...(file?.verdict?.test_problem && { test_problem: redact(file.verdict.test_problem) }),
          started_at: file?.started_at,
          ended_at: file?.ended_at,
          end_reason: file?.end_reason ?? p.end_reason,
          usd: file?.costs ? Object.values(file.costs).reduce((sum, c) => sum + c.usd, 0) : p.usd,
          ...(file?.costs && { costs: Object.fromEntries(Object.entries(file.costs).map(([who, c]) => [who, costOf(c)])) }),
          turns: (file?.turns ?? []).map((t) => ({ role: t.role, text: redact(t.text), at: t.at })),
          ...(file?.service_calls?.length && {
            services: file.service_calls.map((c) => ({
              service: c.service,
              method: c.method,
              path: redact(c.path),
              status: c.status,
              answered_by: c.answered_by,
              ...(c.fault && { fault: c.fault }),
              at: c.at,
              ...(c.asked && { asked: redact(c.asked) }),
              ...(c.answered && { answered: redact(c.answered) }),
            })),
          }),
        };
      }),
    })),
    claude,
    commits: src.commits,
    ...(src.tokenFindings && {
      token_findings: { ...src.tokenFindings, findings: src.tokenFindings.findings.map((f) => ({ ...f, title: redact(f.title), evidence: f.evidence.map(redact) })) },
    }),
    ...(src.testFixes?.length && { test_fixes: src.testFixes.map((f) => ({ ...f, what: f.what.map(redact), why: redact(f.why) })) }),
    ...(prUrl && { pr: { url: prUrl, number: Number(prUrl.split("/").at(-1)) } }),
    ...(src.activity && { activity: { ...src.activity, ...(src.activity.steps && { steps: src.activity.steps.map((s) => ({ ...s, label: redact(s.label) })) }) } }),
    ...(src.behind?.length && { behind: src.behind }),
    ...(src.report && { report: src.report }),
    ...(src.recorded && { recorded: true }),
  };
}
