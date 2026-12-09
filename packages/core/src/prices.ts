// USD per million tokens, per model (SPEC §5.5). Each entry names its source and the date it was read.
// Projects can override or add models in plan.yaml; an unknown model is an error, never $0.
import { z } from "zod";
import type { NormalizedUsage, Tokens } from "./usage.ts";

const usd = z.number().min(0);

export const Rates = z.object({
  input: usd,
  cache_read: usd,
  /** Anthropic only; OpenAI cache writes are billed as input. */
  cache_write_5m: usd.optional(),
  cache_write_1h: usd.optional(),
  output: usd,
});

export const ModelPrice = Rates.extend({
  source: z.string().url(),
  checked: z.iso.date(),
  /** Higher rates for a request whose prompt (input + cache reads + cache writes) is over `above` tokens. */
  long_context: Rates.extend({ above: z.number().int().positive() }).optional(),
});

export type Rates = z.infer<typeof Rates>;
export type ModelPrice = z.infer<typeof ModelPrice>;
export type PriceTable = Record<string, ModelPrice>;

const ANTHROPIC = "https://platform.claude.com/docs/en/about-claude/pricing";
const OPENAI = "https://developers.openai.com/api/docs/pricing";
const checked = "2026-12-07";

const anthropic = (input: number, cache_read: number, output: number): ModelPrice => ({
  input,
  cache_read,
  cache_write_5m: input * 1.25,
  cache_write_1h: input * 2,
  output,
  source: ANTHROPIC,
  checked,
});

const openai = (input: number, cache_read: number, output: number, long?: [number, number, number]): ModelPrice => ({
  input,
  cache_read,
  output,
  source: OPENAI,
  checked,
  ...(long && { long_context: { above: 272_000, input: long[0], cache_read: long[1], output: long[2] } }),
});

/** Standard tier, global routing, no batch or fast mode. OpenAI's gpt-5.6 models are left out until their cache-write columns are checked. */
export const PRICES: PriceTable = {
  "claude-fable-5-2": anthropic(8, 0.2, 40),
  "claude-opus-5-5": anthropic(4, 0.2, 20),
  "claude-opus-5": anthropic(5, 0.5, 25),
  "claude-opus-4-8": anthropic(5, 0.5, 25),
  "claude-sonnet-5-5": anthropic(2, 0.1, 10),
  "claude-sonnet-5": anthropic(2, 0.2, 10),
  "claude-sonnet-4-6": anthropic(3, 0.3, 15),
  "claude-haiku-5-5": { ...anthropic(0.1, 0.01, 0.5), long_context: { above: 100_000, input: 0.5, cache_read: 0.05, cache_write_5m: 0.625, cache_write_1h: 1, output: 2.5 } },
  "claude-haiku-4-5": anthropic(1, 0.1, 5),
  "gpt-5": openai(1.25, 0.125, 10),
  "gpt-5-mini": openai(0.25, 0.025, 2),
  "gpt-5-nano": openai(0.05, 0.005, 0.4),
  "gpt-5.1": openai(1.25, 0.125, 10),
  "gpt-5.2": openai(1.75, 0.175, 14),
  "gpt-5.4": openai(2.5, 0.25, 15, [5, 0.5, 22.5]),
  "gpt-5.4-mini": openai(0.75, 0.075, 4.5),
  "gpt-5.4-nano": openai(0.2, 0.02, 1.25),
  "gpt-5.5": openai(5, 0.5, 30, [10, 1, 45]),
  "gpt-4.1-mini": openai(0.4, 0.1, 1.6),
};

/** The built-in table with a project's overrides on top. Overrides are validated. */
export function priceTable(overrides: Record<string, unknown> = {}): PriceTable {
  const table: PriceTable = { ...PRICES };
  for (const [model, price] of Object.entries(overrides)) table[model] = ModelPrice.parse(price);
  return table;
}

/** Providers report dated ids ("gpt-5-mini-2025-08-07", "claude-haiku-4-5-20251001"); prices are listed under the bare id. */
export function findPrice(table: PriceTable, model: string): ModelPrice {
  const price = table[model] ?? table[model.replace(/-(\d{4}-\d{2}-\d{2}|\d{8})$/, "")];
  if (!price) throw new Error(`no price for model "${model}"; add it to the plan's price overrides`);
  return price;
}

const promptTokens = (t: Tokens) => t.input + t.cache_read + t.cache_write_5m + t.cache_write_1h;

/** Cost of one request. Long-context rates depend on that request's prompt size, so price each event, then sum. */
export function costUsd(table: PriceTable, usage: NormalizedUsage): number {
  const price = findPrice(table, usage.model);
  const t = usage.tokens;
  const r: Rates = price.long_context && promptTokens(t) > price.long_context.above ? price.long_context : price;
  if ((t.cache_write_5m && r.cache_write_5m === undefined) || (t.cache_write_1h && r.cache_write_1h === undefined)) {
    throw new Error(`model "${usage.model}" reported cache writes but has no cache-write price`);
  }
  const dollars = t.input * r.input + t.cache_read * r.cache_read + t.cache_write_5m * (r.cache_write_5m ?? 0) + t.cache_write_1h * (r.cache_write_1h ?? 0) + t.output * r.output;
  return dollars / 1_000_000;
}
