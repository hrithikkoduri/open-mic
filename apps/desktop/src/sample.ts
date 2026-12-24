// The sample run: a real recorded run (the watch page's own recording,
// packages/progress-page/src/recordings), and four sessions around it, one for each state a session can be in.
import type { BehindNote, WatchRun } from "@open-mic/core";
import recording from "@watch/recordings/booking-safety.json";
import type { Session } from "./sessions.ts";

const source = recording as unknown as WatchRun;
/** The recording kept what was said and judged; here it reads as the thread of the one who played it. */
const played = source.rounds
  .flatMap((r) =>
    r.pairs.flatMap((p, i): BehindNote[] => {
      const note = (n: Partial<BehindNote> & Pick<BehindNote, "at" | "part">, k: string): BehindNote => ({ id: `${r.n}:${i}:${k}`, who: p.persona_id, task_id: p.task_id, ms: 3200, ...n });
      return [
        ...p.turns.flatMap((t, k) => (t.role === "user" ? [note({ at: t.at, part: "user", said: t.text }, `u${k}`)] : [])),
        ...(p.services ?? []).map((c, k) => note({ at: c.at, part: "service", who: c.service, what: `${c.method} ${c.path}`, said: `${c.status} ${c.answered ?? ""}` }, `s${k}`)),
        ...(p.ended_at ? [note({ at: p.ended_at, part: "judge", ms: 7400, pass: p.pass, said: p.reason }, "j")] : []),
      ];
    }),
  )
  .sort((a, b) => a.at.localeCompare(b.at));
const recorded: WatchRun = { ...source, played_free: true, behind: played };

/** The recorded run under another session's name, so each sample session reads as its own. */
export function sampleRun(name: string | undefined): WatchRun {
  if (!name || name === recorded.playground) return recorded;
  return { ...(JSON.parse(JSON.stringify(recorded).replaceAll(recorded.playground, name)) as WatchRun) };
}
export const SAMPLE_REPO = "/Users/you/dev/airline-agent";
export const SAMPLE_WATCH = "https://8080-01a25cc8.runta.dev/?t=…";

const people = source.personas.map(({ id, name, behaviour }) => ({ id, name, behaviour }));
export const sampleSessions: Session[] = [
  {
    index: 0,
    kind: "runta",
    playground: "booking-safety",
    progress: {
      status: "Round 2 · testing",
      rounds: [0.11, 0.89],
      spent_usd: 0.4,
      limit_usd: 25,
      ago: "now",
      tests: [
        { passed: 1, failed: 11, total: 12 },
        { passed: 5, failed: 0, total: 12 },
      ],
      people,
    },
    opensAt: 0.49,
  },
  {
    index: 1,
    kind: "laptop",
    playground: "refund-rules",
    progress: { status: "Plan ready · waiting for your go", rounds: [], spent_usd: 0, limit_usd: 25, ago: "2 h ago", asks: "Confirm the plan: 9 tests, 4 simulated users, up to $25", people },
    opensAt: 0.0985,
    holds: true,
  },
  {
    index: 2,
    kind: "wake",
    playground: "wrong-alert",
    progress: {
      status: "Runta shut it down after round 2",
      rounds: [0.5, 0.75],
      spent_usd: 6.85,
      limit_usd: 40,
      ago: "9 d ago",
      tests: [
        { passed: 6, failed: 6, total: 12 },
        { passed: 9, failed: 3, total: 12 },
      ],
      people,
    },
    problem: "Runta couldn't start it: your Runta credit is used up. Add credit at dashboard.runta.com, then open it again.",
  },
  {
    index: 3,
    kind: "finished",
    playground: "seat-changes",
    progress: { status: "Pull request #3 · 4 rounds", rounds: [0.11, 0.89, 1, 1], spent_usd: 1.62, limit_usd: 25, ago: "Dec 9" },
    opensAt: 1,
  },
  { index: 4, kind: "new" },
];

export const sampleAudit = `# Audit: airline-agent

Open Mic read your repo on this Mac. Nothing left it, and no account was needed.

## What your agent is
A customer-service agent for an airline, built on the OpenAI Agents SDK. A triage agent hands each conversation to one of five specialists: seat booking, flight status, FAQ, booking and cancellation, and refunds and compensation.

## What it can change
| Tool | What it does | Risk |
|---|---|---|
| \`cancel_flight\` | Cancels a booking | Cancels without reading the confirmation number back |
| \`book_new_flight\` | Rebooks onto another flight | Picks a flight when the customer names none |
| \`update_seat\` | Changes a seat | Accepts a confirmation number the customer never gave |
| \`issue_compensation\` | Creates a voucher | No check that a real disruption happened |

## Keys and outside hosts
- **No keys in the repo.** \`OPENAI_API_KEY\` is read from the environment.
- **One outside host:** \`api.openai.com\`. On the agent computer, only that host is reachable.

## What is worth testing first
1. **Booking safety.** It can cancel or rebook the wrong booking, or do it without a clear yes.
2. **Compensation.** It may issue vouchers that aren't due.
3. **Handoffs.** A customer passed between specialists can lose what they already said.
`;

/** The report, built from the run itself so its numbers are the run's. */
export function sampleReport(run: WatchRun): string {
  const pct = (n?: number) => (n === undefined ? "–" : `${Math.round(n * 100)}%`);
  const rows = run.rounds.map((r) => `| ${r.token_saving ? "Token round" : `Round ${r.n}`} | ${pct(r.core_pass_rate)} | ${pct(r.fresh_pass_rate)} | $${r.usd.toFixed(2)} |`).join("\n");
  const fixes = run.commits.map((c) => `- **${c.round ? `Round ${c.round}` : "Tokens"}:** ${c.subject.replace(/^.*?:\s*/, "")}`).join("\n");
  return `# Report: ${run.playground}

Your agent went from **${pct(run.rounds[0]?.core_pass_rate)}** to **${pct(run.rounds.at(-1)?.core_pass_rate)}** of its core tests passing, in ${run.rounds.length} rounds, for **$${run.budget.spent_usd.toFixed(2)}** of a $${run.budget.limit_usd.toFixed(2)} budget.

## What was tested
${run.goals.map((g) => `- ${g.text}`).join("\n")}

## Round by round
| Round | Core tests | New tests | Cost |
|---|---|---|---|
${rows}

## What changed in your agent
${fixes}

## What to look at before merging
- The fixes are on the branch \`${run.branch}\`${run.pr ? `, in pull request #${run.pr.number}` : ""}.
- New tests are drawn fresh every round, so a pass there is not a memorised one.
`;
}
