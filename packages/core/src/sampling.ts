// Which task × persona pairs run in a round (SPEC §5.4). Deterministic from the plan's seed:
// the same plan always gives the same pairs, so a round can be re-run and compared.
//   core:  one pair per task, the same every round: the task with its own user (task.user), or one dealt from the
//          seed when the plan names none. Scores across rounds compare these.
//   fresh: the shuffle. New pairs each round (a task with a user other than its own), never one an earlier round
//          used, and never a task whose customer the agent's data names (user_fixed). They catch overfitting.
import type { Plan } from "./plan.ts";
import type { Pair } from "./results.ts";

type Sampled = Pick<Plan, "seed" | "fresh_per_round"> & { tasks: Array<{ id: string; user?: string; user_fixed?: boolean }>; personas: Array<{ id: string }> };

export interface RoundPairs {
  core: Pair[];
  fresh: Pair[];
}

export const pairKey = (p: Pick<Pair, "task_id" | "persona_id">) => `${p.task_id}:${p.persona_id}`;

/** mulberry32: a small, fast seeded generator; plenty for shuffling a few hundred pairs. */
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: readonly T[], next: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Ids sorted, so reordering the YAML doesn't change the sample. */
const ids = (items: Array<{ id: string }>) => items.map((i) => i.id).sort();

/** A separate stream per round, so round 3's fresh pairs don't depend on how many round 2 drew. */
const roundSeed = (seed: number, round: number) => (seed ^ Math.imul(round, 0x9e3779b1)) >>> 0;

export function corePairs(plan: Sampled): Pair[] {
  const next = random(plan.seed);
  const tasks = shuffled(ids(plan.tasks), next);
  const personas = shuffled(ids(plan.personas), next);
  const own = new Map(plan.tasks.map((t) => [t.id, t.user]));
  const isUser = new Set(personas);
  return tasks.map((task_id, i) => {
    const user = own.get(task_id);
    return { task_id, persona_id: user && isUser.has(user) ? user : personas[i % personas.length], kind: "core" };
  });
}

/** Which persona plays each task in its core pair: task id → persona id. */
export const playedBy = (plan: Sampled): Record<string, string> => Object.fromEntries(corePairs(plan).map((p) => [p.task_id, p.persona_id]));

/** Pairs for round `round` (1-based). Fresh pairs may be fewer than asked once every pair has been used. */
export function samplePairs(plan: Sampled, round: number): RoundPairs {
  if (!Number.isInteger(round) || round < 1) throw new Error(`round must be a positive integer, got ${round}`);
  const core = corePairs(plan);
  const used = new Set(core.map(pairKey));
  const open = plan.tasks.filter((t) => !t.user_fixed);
  const everyPair = ids(open).flatMap((task_id) => ids(plan.personas).map((persona_id) => ({ task_id, persona_id })));
  let fresh: Pair[] = [];
  for (let r = 1; r <= round; r++) {
    const pool = everyPair.filter((p) => !used.has(pairKey(p)));
    // Different tasks first: two shuffled tests of the same task in one round say less than two of different ones.
    const dealt = shuffled(pool, random(roundSeed(plan.seed, r)));
    const firstOfTask = dealt.filter((p, i) => dealt.findIndex((q) => q.task_id === p.task_id) === i);
    fresh = [...firstOfTask, ...dealt.filter((p) => !firstOfTask.includes(p))].slice(0, plan.fresh_per_round).map((p) => ({ ...p, kind: "fresh" as const }));
    for (const p of fresh) used.add(pairKey(p));
  }
  return { core, fresh };
}
