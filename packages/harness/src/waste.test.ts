import { describe, expect, it } from "vitest";
import type { SavedRequest } from "./llm-proxy.ts";
import { findWaste, readCall } from "./waste.ts";

const long = (words: string, tokens: number) => `${words} `.repeat(Math.ceil((tokens * 4) / (words.length + 1)));
const SYSTEM = long("You are a careful research agent. Use your tools.", 1400);
const TOOLS = ["get_financials", "web_search", "get_filings", "browser", "send_email", "make_chart"].map((name) => ({
  name,
  description: long(`${name} does one thing well.`, 150),
  input_schema: { type: "object" },
}));

/** An Anthropic conversation of `n` calls: each call carries everything before it, with one tool call and its result a step. */
function anthropic(
  n: number,
  o: { system?: (call: number) => unknown; tools?: object[]; result?: (step: number) => string; mark?: (step: number, last: boolean) => boolean; args?: (step: number) => object } = {},
) {
  const bodies: string[] = [];
  for (let call = 0; call < n; call++) {
    const messages: object[] = [{ role: "user", content: "Revenue of United Rentals for 2024?" }];
    for (let step = 0; step < call; step++) {
      messages.push({ role: "assistant", content: [{ type: "tool_use", id: `t${step}`, name: step % 2 ? "web_search" : "get_financials", input: o.args?.(step) ?? { ticker: "URI", step } }] });
      const marked = o.mark?.(step, step === call - 1);
      messages.push({ role: "user", content: [{ type: "tool_result", tool_use_id: `t${step}`, content: o.result?.(step) ?? "ok", ...(marked && { cache_control: { type: "ephemeral" } }) }] });
    }
    bodies.push(JSON.stringify({ model: "claude-sonnet-5", system: o.system?.(call) ?? SYSTEM, tools: o.tools ?? TOOLS, messages }));
  }
  return bodies;
}

const run = (talks: string[][], api = "anthropic_messages", counts?: { sent: number; cached: number }) => {
  const saved = new Map<string, SavedRequest>();
  const conversations = talks.map((bodies, t) => ({
    key: `test-${t}`,
    ...counts,
    ids: bodies.map((body, i) => {
      const id = `req-${t}-${i}`;
      saved.set(id, { id, at: "2026-12-09T10:00:00.000Z", host: "api.anthropic.com", path: "/v1/messages", api, headers: {}, body });
      return id;
    }),
  }));
  return findWaste(saved, conversations);
};
const kinds = (r: ReturnType<typeof findWaste>) => r.findings.map((f) => f.kind);

describe("token waste in what the agent really sent", () => {
  it("finds an opening that is never marked for caching, and says what it costs a conversation", () => {
    const report = run([anthropic(6), anthropic(6)]);
    expect(report).toMatchObject({ conversations: 2, calls: 12, calls_per_conversation: 6 });
    const f = report.findings.find((x) => x.kind === "nothing_cached")!;
    expect(f.evidence[0]).toBe("No request carries a cache mark (cache_control)");
    // about 2,300 tokens of instructions and tools, sent five more times at full price
    expect(f.tokens_per_conversation).toBeGreaterThan(9000);
    expect(f.tokens_per_conversation).toBeLessThan(12000);
  });

  it("is content with an opening and a conversation tail that are both marked", () => {
    const system = [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }];
    const report = run([anthropic(6, { system: () => system, mark: (_, last) => last })]);
    expect(kinds(report)).not.toContain("nothing_cached");
    expect(kinds(report)).not.toContain("history_not_cached");
  });

  it("finds a conversation that is sent at full price behind a cached opening", () => {
    const system = [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }];
    const report = run([anthropic(7, { system: () => system, result: () => long("A paragraph of search results.", 700) })]);
    expect(kinds(report)).toContain("history_not_cached");
  });

  it("finds the clock in the instructions, and shows the two readings", () => {
    const report = run([anthropic(5, { system: (call) => `Today is 2026-12-09T16:5${call}:07Z. ${SYSTEM}` })]);
    const f = report.findings.find((x) => x.kind === "prompt_changes")!;
    expect(f.evidence[0]).toMatch(/At character \d+ of the instructions: "0" became "1"/);
  });

  it("tells a user's own memory in the middle of the instructions from a clock: smaller, and said differently", () => {
    const withMemory = (who: string) => `You are Dexter.\n### What you know about the user\n${who}\n### Rules\n${SYSTEM}`;
    const report = run(
      [anthropic(4, { system: () => withMemory("Tom holds NVDA and retires in 3 years") }), anthropic(4, { system: () => withMemory("Rosa is new to investing") })],
      "anthropic_messages",
      { sent: 30000, cached: 27000 },
    );
    expect(kinds(report)).not.toContain("prompt_changes");
    const f = report.findings.find((x) => x.kind === "prompt_differs_per_user")!;
    expect(f.evidence[0]).toMatch(/"Tom holds NVDA and retires in 3 years" in one conversation, "Rosa is new to investing" in the next/);
    // never more than what was really charged in full: 3,000 tokens a conversation here
    expect(f.tokens_per_conversation).toBeLessThanOrEqual(3000);
  });

  it("does not call two agents' different instructions a change", () => {
    const other = long("You handle seat changes only. Ask for the confirmation number first.", 1400);
    const report = run([anthropic(4, { system: (call) => (call % 2 ? other : SYSTEM) })]);
    expect(kinds(report)).not.toContain("prompt_changes");
  });

  it("finds big tool results that are carried through later calls, by tool", () => {
    const report = run([anthropic(6, { result: (step) => (step === 0 ? long('{"period":"2024","revenue":15350000000}', 4000) : "ok") })]);
    const f = report.findings.find((x) => x.kind === "big_tool_results")!;
    expect(f.evidence).toEqual(["get_financials: 1 result of about 4,000 tokens each, sent again 4.0 times on average"]);
    expect(f.tokens_per_conversation).toBe(16000);
  });

  it("finds tools that are offered on every call and never used", () => {
    const f = run([anthropic(4)]).findings.find((x) => x.kind === "unused_tools")!;
    expect(f.title).toBe("4 tools of 6 are described to the model on every call and were not used once in this round");
    expect(f.evidence[0]).toMatch(/get_filings \(\d+\), browser \(\d+\), send_email \(\d+\), make_chart \(\d+\)|browser/);
  });

  it("finds the same call made twice", () => {
    const f = run([anthropic(6, { args: () => ({ ticker: "URI" }) })]).findings.find((x) => x.kind === "repeated_calls")!;
    expect(f.evidence).toEqual(["get_financials: 2 repeats, web_search: 1 repeat"]);
  });

  it("reads OpenAI's two formats, and flags a steady opening that the provider still did not cache", () => {
    const responses = JSON.stringify({
      instructions: SYSTEM,
      tools: [{ type: "function", name: "lookup_booking", description: "Looks a booking up" }],
      input: [
        { role: "user", content: "Move me to 12C" },
        { type: "function_call", call_id: "c1", name: "lookup_booking", arguments: '{"code":"IR-D204"}' },
        { type: "function_call_output", call_id: "c1", output: '{"seat":"14A"}' },
      ],
    });
    expect(readCall("openai_responses", responses)).toMatchObject({ marked: false, called: [{ id: "c1", name: "lookup_booking" }], results: [{ id: "c1", text: '{"seat":"14A"}' }] });
    const chat = JSON.stringify({
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: "Move me to 12C" },
        { role: "assistant", tool_calls: [{ id: "c1", function: { name: "lookup_booking", arguments: "{}" } }] },
        { role: "tool", tool_call_id: "c1", content: "ok" },
      ],
      tools: [{ type: "function", function: { name: "lookup_booking" } }],
    });
    expect(readCall("openai_chat", chat)).toMatchObject({ called: [{ name: "lookup_booking" }], results: [{ id: "c1" }], tools: [{ name: "lookup_booking" }] });
    const report = run([[responses, responses, responses, responses]], "openai_responses", { sent: 8000, cached: 400 });
    expect(report.cached_share).toBe(0.05);
    expect(kinds(report)).toEqual(["little_cached"]);
    expect(kinds(run([[responses, responses, responses, responses]], "openai_responses", { sent: 8000, cached: 6400 }))).toEqual([]);
  });

  it("gives the sizes to reason from, and prescribes nothing", () => {
    const report = run([anthropic(4)]);
    expect(report.instruction_tokens).toBeGreaterThan(1300);
    expect(report.tools.map((x) => x.name).sort()).toEqual([...TOOLS.map((x) => x.name)].sort());
    expect(report.tools.find((x) => x.name === "get_financials")).toMatchObject({ calls: 2 });
    expect(report.tools.find((x) => x.name === "send_email")).toMatchObject({ calls: 0 });
    expect(JSON.stringify(report)).not.toMatch(/"fix"|"safe"/);
  });

  it("reads a conversation from the request that carries most of it, when a side call with no history comes last", () => {
    const main = anthropic(6, { result: (step) => (step === 0 ? long('{"period":"2024","revenue":15350000000}', 4000) : "ok") });
    const side = JSON.stringify({ model: "claude-haiku-4-5", system: "Sum this up in a line.", messages: [{ role: "user", content: "..." }] });
    const report = run([[...main, side]]);
    expect(report.findings.map((f) => f.kind)).toContain("big_tool_results");
    expect(report.tools.find((x) => x.name === "get_financials")?.calls).toBe(3);
  });

  it("has nothing to say about a lean agent, or about requests it cannot read", () => {
    const system = [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }];
    const lean = run([anthropic(3, { system: () => system, tools: TOOLS.slice(0, 2), mark: (_, last) => last })]);
    expect(lean.findings).toEqual([]);
    expect(run([["not json"]]).conversations).toBe(0);
  });
});
