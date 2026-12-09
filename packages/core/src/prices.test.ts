import { describe, expect, it } from "vitest";
import { costUsd, findPrice, priceTable, PRICES } from "./prices.ts";
import { noTokens, type NormalizedUsage, type Tokens } from "./usage.ts";

const usage = (model: string, tokens: Partial<Tokens>): NormalizedUsage => ({ event_id: "e", model, tokens: { ...noTokens(), ...tokens } });

describe("costUsd", () => {
  it("prices the real Opus 5.5 event from M0", () => {
    // 96 input × $4 + 44,666 cache reads × $0.20 + 112 1-hour writes × $8 + 78 output × $20, per million.
    const cost = costUsd(PRICES, usage("claude-opus-5-5", { input: 96, cache_read: 44666, cache_write_1h: 112, output: 78 }));
    expect(cost).toBeCloseTo((96 * 4 + 44666 * 0.2 + 112 * 8 + 78 * 20) / 1e6, 12);
  });

  it("prices a dated OpenAI id under its bare name", () => {
    const cost = costUsd(PRICES, usage("gpt-5-mini-2025-08-07", { input: 114, cache_read: 12288, output: 1492 }));
    expect(cost).toBeCloseTo((114 * 0.25 + 12288 * 0.025 + 1492 * 2) / 1e6, 12);
  });

  it("uses Haiku 5.5's higher rates once the prompt passes 100K tokens, counting cache reads", () => {
    const small = costUsd(PRICES, usage("claude-haiku-5-5", { input: 50_000, cache_read: 50_000, output: 1_000 }));
    const large = costUsd(PRICES, usage("claude-haiku-5-5", { input: 50_000, cache_read: 50_001, output: 1_000 }));
    expect(small).toBeCloseTo((50_000 * 0.1 + 50_000 * 0.01 + 1_000 * 0.5) / 1e6, 12);
    expect(large).toBeCloseTo((50_000 * 0.5 + 50_001 * 0.05 + 1_000 * 2.5) / 1e6, 12);
  });

  it("uses gpt-5.5's long-context rates above 272K", () => {
    expect(costUsd(PRICES, usage("gpt-5.5", { input: 272_001 }))).toBeCloseTo((272_001 * 10) / 1e6, 12);
    expect(costUsd(PRICES, usage("gpt-5.5", { input: 272_000 }))).toBeCloseTo((272_000 * 5) / 1e6, 12);
  });

  it("prices a dated model id as the model it is, in OpenAI's form and Anthropic's", () => {
    expect(costUsd(PRICES, usage("claude-haiku-4-5-20251001", { input: 1_000_000 }))).toBeCloseTo(1, 12);
    expect(costUsd(PRICES, usage("gpt-5-mini-2025-08-07", { input: 1_000_000 }))).toBeCloseTo(0.25, 12);
  });

  it("refuses an unknown model instead of pricing it at $0", () => {
    expect(() => costUsd(PRICES, usage("some-new-model", { input: 10 }))).toThrow(/no price for model/);
  });

  it("refuses cache writes on a model with no cache-write price", () => {
    expect(() => costUsd(PRICES, usage("gpt-5", { cache_write_5m: 10 }))).toThrow(/no cache-write price/);
  });
});

describe("priceTable", () => {
  it("lets a project override or add a model", () => {
    const table = priceTable({ "my-model": { input: 1, cache_read: 0.1, output: 2, source: "https://example.com/prices", checked: "2026-12-07" } });
    expect(costUsd(table, usage("my-model", { input: 1_000_000 }))).toBe(1);
    expect(table["gpt-5"]).toEqual(PRICES["gpt-5"]);
  });

  it("rejects an override without a source", () => {
    expect(() => priceTable({ "my-model": { input: 1, cache_read: 0.1, output: 2 } })).toThrow();
  });

  it("does not match a bare id to a longer model name", () => {
    expect(findPrice(PRICES, "gpt-5-mini").input).toBe(0.25);
    expect(findPrice(PRICES, "gpt-5").input).toBe(1.25);
  });
});
