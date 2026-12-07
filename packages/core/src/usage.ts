// Runta llm_usage events → tokens per pair (SPEC §5.5).
// Runta passes token counts through as each provider reports them (FRICTION #25): OpenAI's input_tokens
// includes cached tokens, Anthropic's excludes cache reads and writes. normalizeUsage puts both on one footing.
import { z } from "zod";

const count = z.number().int().min(0).nullish();

/** The fields we read from a `/v2/events` item. Everything else is ignored. */
export const UsageEvent = z.object({
  id: z.string(),
  runtime_id: z.string(),
  kind: z.literal("llm_usage"),
  occurred_at_unix_millis: z.number(),
  payload: z.object({
    model: z.string().nullish(),
    provider_request_id: z.string().nullish(),
    attributes: z.object({ api: z.string().nullish() }).nullish(),
    timing: z.object({ started_at_unix_ms: z.number().nullish(), completed_at_unix_ms: z.number().nullish() }).nullish(),
    usage: z.object({ input_tokens: count, output_tokens: count, cache_read_input_tokens: count, cache_creation_input_tokens: count }),
    usage_details: z.object({ cache_creation: z.object({ ephemeral_5m_input_tokens: count, ephemeral_1h_input_tokens: count }).nullish() }).nullish(),
  }),
});
export type UsageEvent = z.infer<typeof UsageEvent>;

/** Disjoint token buckets: each token is in exactly one, so each can be priced on its own. */
export interface Tokens {
  input: number;
  cache_read: number;
  cache_write_5m: number;
  cache_write_1h: number;
  output: number;
}

export interface NormalizedUsage {
  event_id: string;
  model: string;
  tokens: Tokens;
}

export const noTokens = (): Tokens => ({ input: 0, cache_read: 0, cache_write_5m: 0, cache_write_1h: 0, output: 0 });

export function addTokens(a: Tokens, b: Tokens): Tokens {
  return {
    input: a.input + b.input,
    cache_read: a.cache_read + b.cache_read,
    cache_write_5m: a.cache_write_5m + b.cache_write_5m,
    cache_write_1h: a.cache_write_1h + b.cache_write_1h,
    output: a.output + b.output,
  };
}

/** Split one event into disjoint buckets. Throws for an API whose counting rules we haven't checked. */
export function normalizeUsage(event: UsageEvent): NormalizedUsage {
  const { payload } = event;
  const api = payload.attributes?.api ?? "";
  const u = payload.usage;
  const input = u.input_tokens ?? 0;
  const cacheRead = u.cache_read_input_tokens ?? 0;
  const output = u.output_tokens ?? 0;
  const model = payload.model ?? "unknown";
  if (api.startsWith("openai")) {
    // OpenAI: cached tokens are a part of input_tokens, and cache writes aren't billed separately.
    return { event_id: event.id, model, tokens: { ...noTokens(), input: input - cacheRead, cache_read: cacheRead, output } };
  }
  if (api.startsWith("anthropic")) {
    // Anthropic: input_tokens excludes cache reads and writes; writes are priced by cache lifetime.
    const writes = u.cache_creation_input_tokens ?? 0;
    const split = payload.usage_details?.cache_creation;
    const oneHour = split?.ephemeral_1h_input_tokens ?? 0;
    const fiveMin = split ? (split.ephemeral_5m_input_tokens ?? 0) : writes;
    return { event_id: event.id, model, tokens: { input, cache_read: cacheRead, cache_write_5m: fiveMin, cache_write_1h: oneHour, output } };
  }
  throw new Error(`event ${event.id}: unknown API "${api}", token counting rules not checked`);
}

/** When a pair ran on the agent computer (by its clock), and any provider request ids its adapter reported. */
export interface PairWindow {
  key: string;
  start_ms: number;
  end_ms: number;
  request_ids?: string[];
}

export interface Unassigned {
  event_id: string;
  reason: "no_window" | "ambiguous" | "unknown_api";
}

export interface Assignment {
  byPair: Map<string, NormalizedUsage[]>;
  unassigned: Unassigned[];
}

/**
 * Put each usage event on the pair that caused it: exactly by provider request id when the adapter reported one,
 * otherwise by when the call started. Pairs run one at a time, so windows don't overlap; `slackMs` absorbs the
 * small gap between the agent computer's clock and the gateway's (34 ms in M0). Events that fit no pair, or more than one,
 * are returned, never dropped.
 */
export function assignUsage(events: UsageEvent[], windows: PairWindow[], slackMs = 500): Assignment {
  const byPair = new Map<string, NormalizedUsage[]>(windows.map((w) => [w.key, []]));
  const byRequest = new Map<string, string>();
  for (const w of windows) for (const id of w.request_ids ?? []) byRequest.set(id, w.key);
  const unassigned: Unassigned[] = [];

  for (const event of events) {
    let usage: NormalizedUsage;
    try {
      usage = normalizeUsage(event);
    } catch {
      unassigned.push({ event_id: event.id, reason: "unknown_api" });
      continue;
    }
    const exact = event.payload.provider_request_id ? byRequest.get(event.payload.provider_request_id) : undefined;
    if (exact) {
      byPair.get(exact)!.push(usage);
      continue;
    }
    const at = event.payload.timing?.started_at_unix_ms ?? event.occurred_at_unix_millis;
    const fits = windows.filter((w) => at >= w.start_ms - slackMs && at <= w.end_ms + slackMs);
    if (fits.length === 1) byPair.get(fits[0].key)!.push(usage);
    else unassigned.push({ event_id: event.id, reason: fits.length ? "ambiguous" : "no_window" });
  }
  return { byPair, unassigned };
}

export const totalTokens = (usages: NormalizedUsage[]) => usages.reduce((sum, u) => addTokens(sum, u.tokens), noTokens());
