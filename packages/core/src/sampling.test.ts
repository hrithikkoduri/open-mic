import { describe, expect, it } from "vitest";
import { corePairs, pairKey, samplePairs } from "./sampling.ts";

const plan = (tasks: number, personas: number, fresh_per_round = 5, seed = 42) => ({
  seed,
  fresh_per_round,
  tasks: Array.from({ length: tasks }, (_, i) => ({ id: `t${i}` })),
  personas: Array.from({ length: personas }, (_, i) => ({ id: `p${i}` })),
});

describe("corePairs", () => {
  it("has exactly one pair per task", () => {
    const core = corePairs(plan(12, 4));
    expect(core.map((p) => p.task_id).sort()).toEqual(
      plan(12, 4)
        .tasks.map((t) => t.id)
        .sort(),
    );
    expect(core.every((p) => p.kind === "core")).toBe(true);
  });

  it("spreads personas evenly", () => {
    const counts = new Map<string, number>();
    for (const p of corePairs(plan(12, 4))) counts.set(p.persona_id, (counts.get(p.persona_id) ?? 0) + 1);
    expect([...counts.values()]).toEqual([3, 3, 3, 3]);
  });

  it("is the same for the same seed, different for another", () => {
    expect(corePairs(plan(12, 4))).toEqual(corePairs(plan(12, 4)));
    expect(corePairs(plan(12, 4, 5, 7))).not.toEqual(corePairs(plan(12, 4)));
  });

  it("ignores the order tasks and personas are written in", () => {
    const p = plan(12, 4);
    const reordered = { ...p, tasks: [...p.tasks].reverse(), personas: [...p.personas].reverse() };
    expect(corePairs(reordered)).toEqual(corePairs(p));
  });
});

describe("samplePairs", () => {
  it("keeps the core pairs fixed across rounds", () => {
    const p = plan(10, 3);
    expect(samplePairs(p, 3).core).toEqual(samplePairs(p, 1).core);
  });

  it("never repeats a fresh pair, and never draws a core one", () => {
    const p = plan(10, 3, 5);
    const core = new Set(corePairs(p).map(pairKey));
    const seen = new Set<string>();
    for (let r = 1; r <= 4; r++) {
      const { fresh } = samplePairs(p, r);
      expect(fresh).toHaveLength(5);
      for (const f of fresh) {
        expect(f.kind).toBe("fresh");
        expect(core.has(pairKey(f))).toBe(false);
        expect(seen.has(pairKey(f))).toBe(false);
        seen.add(pairKey(f));
      }
    }
  });

  it("gives the same round the same pairs", () => {
    expect(samplePairs(plan(10, 3), 2)).toEqual(samplePairs(plan(10, 3), 2));
  });

  it("returns fewer fresh pairs once the pool runs out", () => {
    // 3 tasks × 2 personas = 6 pairs; 3 are core, so 3 are left for fresh.
    const p = plan(3, 2, 2);
    expect(samplePairs(p, 1).fresh).toHaveLength(2);
    expect(samplePairs(p, 2).fresh).toHaveLength(1);
    expect(samplePairs(p, 3).fresh).toHaveLength(0);
  });

  it("rejects round 0", () => {
    expect(() => samplePairs(plan(3, 2), 0)).toThrow(/positive integer/);
  });
});
