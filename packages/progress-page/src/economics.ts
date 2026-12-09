// Where the run's money and tokens went. Two kinds of spending that mean different things: your agent's (what a
// conversation with it costs, in testing as in production) and the testing's (the simulated users, the simulated
// services and the judge, which only exist here). Pure: the tests in, the sums out.
import type { WatchCost, WatchPair } from "@open-mic/core";
import type { PairView, RoundView } from "./view.ts";

export const TESTING = ["simulated_user", "fake_service", "judge"] as const;
export type Role = "agent" | (typeof TESTING)[number];
export const ROLE_LABEL: Record<Role, string> = { agent: "Your agent", simulated_user: "Simulated users", fake_service: "Simulated services", judge: "The judge" };

const NONE: WatchCost = { input: 0, cached: 0, cache_write: 0, output: 0, usd: 0 };
export const add = (a: WatchCost, b: WatchCost = NONE): WatchCost => ({
  input: a.input + b.input,
  cached: a.cached + b.cached,
  cache_write: a.cache_write + b.cache_write,
  output: a.output + b.output,
  usd: a.usd + b.usd,
});

/** Everything sent to the model: fresh input, input read from the cache, and input written to it. */
export const sent = (c: WatchCost) => c.input + c.cached + c.cache_write;
/** The share of what was sent that came from the cache, 0 to 1. */
export const cachedShare = (c: WatchCost) => (sent(c) ? c.cached / sent(c) : 0);

export interface Spend {
  /** Tests whose costs are known (they have finished and their counts were kept). */
  counted: number;
  tests: number;
  byRole: Record<Role, WatchCost>;
  /** The three testing roles together. */
  testing: WatchCost;
  usd: number;
}

const testingOf = (costs: NonNullable<WatchPair["costs"]>) => TESTING.reduce((sum, role) => add(sum, costs[role]), NONE);

export function spendOf(pairs: PairView[]): Spend {
  const byRole: Record<Role, WatchCost> = { agent: NONE, simulated_user: NONE, fake_service: NONE, judge: NONE };
  let counted = 0;
  let known = 0;
  for (const { pair } of pairs) {
    if (pair.costs) {
      counted++;
      for (const role of Object.keys(byRole) as Role[]) byRole[role] = add(byRole[role], pair.costs[role]);
    } else known += pair.usd ?? 0; // an older run: the total is known, the split is not
  }
  const testing = TESTING.reduce((sum, role) => add(sum, byRole[role]), NONE);
  return { counted, tests: pairs.length, byRole, testing, usd: byRole.agent.usd + testing.usd + known };
}

export interface TestSpend {
  view: PairView;
  agent?: WatchCost;
  testing?: WatchCost;
  usd?: number;
}

export const testSpend = (view: PairView): TestSpend => ({
  view,
  ...(view.pair.costs && { agent: view.pair.costs.agent ?? NONE, testing: testingOf(view.pair.costs) }),
  usd: view.pair.costs ? (view.pair.costs.agent?.usd ?? 0) + testingOf(view.pair.costs).usd : view.pair.usd,
});

export interface RoundSpend extends Spend {
  round: RoundView;
  /** What one conversation with the agent cost in this round, on average; undefined until a test's costs are in. */
  agentPerTest?: WatchCost;
}

export function roundSpend(round: RoundView): RoundSpend {
  const spend = spendOf(round.pairs);
  const a = spend.byRole.agent;
  const per = (n: number) => Math.round(n / spend.counted);
  return {
    ...spend,
    round,
    ...(spend.counted && { agentPerTest: { input: per(a.input), cached: per(a.cached), cache_write: per(a.cache_write), output: per(a.output), usd: a.usd / spend.counted } }),
  };
}

export interface FixEffect {
  before: RoundView;
  after: RoundView;
  /** Core tests that ran, and were costed, in both rounds. */
  tests: number;
  /** One conversation with the agent, averaged over those tests. */
  usd: { before: number; after: number };
  sent: { before: number; after: number };
  cached: { before: number; after: number };
  passed: { before: number; after: number };
}

/** What the token fixes changed: the last test round against the token round, on the tests both ran. */
export function fixEffect(rounds: RoundView[]): FixEffect | undefined {
  const after = rounds.findLast((r) => r.tokenSaving && !r.running);
  const before = rounds.findLast((r) => !r.tokenSaving && !r.running);
  if (!after || !before) return undefined;
  const key = (p: PairView) => `${p.pair.task_id}\u0000${p.pair.persona_id}`;
  const was = new Map(before.pairs.filter((p) => p.pair.costs?.agent).map((p) => [key(p), p]));
  const both = after.pairs.filter((p) => p.pair.costs?.agent && was.has(key(p))).map((p) => ({ before: was.get(key(p))!, after: p }));
  if (!both.length) return undefined;
  const side = (s: "before" | "after") => {
    const total = both.reduce((sum, m) => add(sum, m[s].pair.costs!.agent), NONE);
    return { usd: total.usd / both.length, sent: sent(total) / both.length, cached: cachedShare(total), passed: both.filter((m) => m[s].status === "passed").length };
  };
  const [b, a] = [side("before"), side("after")];
  return {
    before,
    after,
    tests: both.length,
    usd: { before: b.usd, after: a.usd },
    sent: { before: b.sent, after: a.sent },
    cached: { before: b.cached, after: a.cached },
    passed: { before: b.passed, after: a.passed },
  };
}

/** "−23%" or "+4%": how the second number compares with the first. */
export const changeOf = (before: number, after: number) => {
  const pct = before ? Math.round(((after - before) / before) * 100) : 0;
  return `${pct > 0 ? "+" : pct < 0 ? "−" : ""}${Math.abs(pct)}%`;
};

/** 950 → "950", 12 430 → "12.4k", 1 250 000 → "1.25M". */
export function tokens(n: number): string {
  if (n < 1000) return String(Math.round(n));
  if (n < 999_950) return `${(n / 1000).toFixed(n < 99_950 ? 1 : 0)}k`;
  return `${(n / 1_000_000).toFixed(2)}M`;
}

/** Dollars with enough digits to tell two small costs apart: "$0.043", "$2.31". */
export const dollars = (usd: number) => (usd === 0 ? "$0" : usd < 0.995 ? `$${usd.toFixed(3)}` : `$${usd.toFixed(2)}`);
export const percent = (share: number) => `${Math.round(share * 100)}%`;
