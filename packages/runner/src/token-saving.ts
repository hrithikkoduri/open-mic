// The token-saving check's numbers (SPEC §5.5): the agent's own LLM requests from the last round, sent again with
// Runta's token saving off and then on. Same requests, so the difference is what token saving trimmed.
import { costUsd, findPrice, normalizeUsage, type PriceTable, type ReplaySummary, type UsageEvent } from "@agent-playground/core";
import type { ReplayedCall } from "./run-pair.ts";

/** Every prompt token, cached or not (normalized so OpenAI and Anthropic count alike). */
function promptTokens(c: ReplayedCall): { tokens: number; event: UsageEvent } | undefined {
  if (!c.usage || !c.model) return undefined;
  const event: UsageEvent = {
    id: c.id,
    runtime_id: "replay",
    kind: "llm_usage",
    occurred_at_unix_millis: 0,
    payload: { model: c.model, provider_request_id: c.id, attributes: { api: c.api }, usage: c.usage },
  };
  const t = normalizeUsage(event).tokens;
  return { tokens: t.input + t.cache_read + t.cache_write_5m + t.cache_write_1h, event };
}

/** What the input would cost at the model's uncached rate: so prompt caching between the two passes can't skew it. */
function inputUsd(prices: PriceTable, model: string, tokens: number): number {
  return (findPrice(prices, model).input * tokens) / 1_000_000;
}

export function summarizeReplay(off: ReplayedCall[], on: ReplayedCall[], taskOf: Map<string, string>, prices: PriceTable): ReplaySummary {
  const onById = new Map(on.map((c) => [c.id, c]));
  const both = off.flatMap((o) => {
    const a = promptTokens(o);
    const b = promptTokens(onById.get(o.id) ?? o);
    return a && b && onById.get(o.id)?.usage ? [{ id: o.id, model: o.model!, task: taskOf.get(o.id) ?? "unknown", off: a, on: b }] : [];
  });
  const priced = (model: string, tokens: number) => {
    try {
      return inputUsd(prices, model, tokens);
    } catch {
      return 0; // an unpriced model still counts its tokens
    }
  };
  const billed = (calls: ReplayedCall[]) =>
    calls.reduce((sum, c) => {
      const p = promptTokens(c);
      try {
        return sum + (p ? costUsd(prices, normalizeUsage(p.event)) : 0);
      } catch {
        return sum;
      }
    }, 0);
  const tasks = [...new Set(both.map((c) => c.task))];
  return {
    calls: both.length,
    failed: off.length - both.length,
    input_tokens: { off: both.reduce((s, c) => s + c.off.tokens, 0), on: both.reduce((s, c) => s + c.on.tokens, 0) },
    input_usd: { off: both.reduce((s, c) => s + priced(c.model, c.off.tokens), 0), on: both.reduce((s, c) => s + priced(c.model, c.on.tokens), 0) },
    usd: billed(off) + billed(on),
    by_task: tasks.map((task_id) => {
      const mine = both.filter((c) => c.task === task_id);
      return { task_id, calls: mine.length, off_tokens: mine.reduce((s, c) => s + c.off.tokens, 0), on_tokens: mine.reduce((s, c) => s + c.on.tokens, 0) };
    }),
  };
}
