import { describe, expect, it } from "vitest";
import { assignUsage, normalizeUsage, totalTokens, UsageEvent, type PairWindow } from "./usage.ts";

// Shapes copied from real /v2/events items (2026-12-06), ids shortened.
const openai = (id: string, startedAt: number, requestId = `req_${id}`) =>
  UsageEvent.parse({
    id,
    runtime_id: "agent-computer",
    kind: "llm_usage",
    occurred_at_unix_millis: startedAt + 1000,
    payload: {
      model: "gpt-5-mini-2025-08-07",
      provider_request_id: requestId,
      attributes: { api: "openai_responses" },
      timing: { started_at_unix_ms: startedAt, completed_at_unix_ms: startedAt + 1000 },
      usage: { cache_creation_input_tokens: null, cache_read_input_tokens: 12288, input_tokens: 12402, output_tokens: 1492, total_tokens: 13894 },
      usage_details: { input_tokens_details: { cache_write_tokens: 0, cached_tokens: 12288 } },
    },
  });

const anthropic = UsageEvent.parse({
  id: "a1",
  runtime_id: "agent-computer",
  kind: "llm_usage",
  occurred_at_unix_millis: 5_000,
  payload: {
    model: "claude-opus-5-5",
    provider_request_id: "req_011",
    attributes: { api: "anthropic_messages" },
    timing: { started_at_unix_ms: 2_000, completed_at_unix_ms: 5_000 },
    usage: { cache_creation_input_tokens: 112, cache_read_input_tokens: 44666, input_tokens: 96, output_tokens: 78, total_tokens: null },
    usage_details: { cache_creation: { ephemeral_1h_input_tokens: 112, ephemeral_5m_input_tokens: 0 } },
  },
});

describe("normalizeUsage", () => {
  it("takes cached tokens out of OpenAI's input count", () => {
    expect(normalizeUsage(openai("o1", 0)).tokens).toEqual({ input: 114, cache_read: 12288, cache_write_5m: 0, cache_write_1h: 0, output: 1492 });
  });

  it("keeps Anthropic's input as is and splits cache writes by lifetime", () => {
    expect(normalizeUsage(anthropic).tokens).toEqual({ input: 96, cache_read: 44666, cache_write_5m: 0, cache_write_1h: 112, output: 78 });
  });

  it("counts Anthropic cache writes as 5-minute when there's no split", () => {
    const noSplit = UsageEvent.parse({ ...anthropic, payload: { ...anthropic.payload, usage_details: null } });
    expect(normalizeUsage(noSplit).tokens.cache_write_5m).toBe(112);
  });

  it("refuses an API whose counting rules aren't checked", () => {
    const other = UsageEvent.parse({ ...anthropic, payload: { ...anthropic.payload, attributes: { api: "gemini_generate" } } });
    expect(() => normalizeUsage(other)).toThrow(/unknown API/);
  });
});

describe("assignUsage", () => {
  const windows: PairWindow[] = [
    { key: "t1:p1", start_ms: 10_000, end_ms: 20_000 },
    { key: "t2:p2", start_ms: 30_000, end_ms: 40_000, request_ids: ["req_late"] },
  ];

  it("assigns by the time a call started", () => {
    const { byPair, unassigned } = assignUsage([openai("e1", 12_000), openai("e2", 35_000)], windows);
    expect(byPair.get("t1:p1")!.map((u) => u.event_id)).toEqual(["e1"]);
    expect(byPair.get("t2:p2")!.map((u) => u.event_id)).toEqual(["e2"]);
    expect(unassigned).toEqual([]);
  });

  it("prefers an exact request id over timing", () => {
    // Started inside t1's window, but t2's adapter reported this request id.
    const { byPair } = assignUsage([openai("e3", 15_000, "req_late")], windows);
    expect(byPair.get("t2:p2")!.map((u) => u.event_id)).toEqual(["e3"]);
    expect(byPair.get("t1:p1")).toEqual([]);
  });

  it("allows a little clock slack at the edges", () => {
    expect(assignUsage([openai("e4", 20_300)], windows).byPair.get("t1:p1")).toHaveLength(1);
    expect(assignUsage([openai("e5", 21_000)], windows).unassigned).toEqual([{ event_id: "e5", reason: "no_window" }]);
  });

  it("returns events that fit two windows instead of guessing", () => {
    const touching: PairWindow[] = [
      { key: "a", start_ms: 0, end_ms: 1_000 },
      { key: "b", start_ms: 1_200, end_ms: 2_000 },
    ];
    expect(assignUsage([openai("e6", 1_100)], touching).unassigned).toEqual([{ event_id: "e6", reason: "ambiguous" }]);
  });

  it("returns events from an unchecked API", () => {
    const other = UsageEvent.parse({ ...anthropic, payload: { ...anthropic.payload, attributes: { api: "gemini_generate" } } });
    expect(assignUsage([other], windows).unassigned).toEqual([{ event_id: "a1", reason: "unknown_api" }]);
  });

  it("sums a pair's tokens", () => {
    const { byPair } = assignUsage([openai("e7", 11_000), openai("e8", 12_000)], windows);
    expect(totalTokens(byPair.get("t1:p1")!)).toEqual({ input: 228, cache_read: 24576, cache_write_5m: 0, cache_write_1h: 0, output: 2984 });
  });
});
