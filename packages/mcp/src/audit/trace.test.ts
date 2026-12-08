import { describe, expect, it } from "vitest";
import { estimateTokenWaste, trimKind } from "./trace.ts";

const rows = JSON.stringify(Array.from({ length: 150 }, (_, i) => ({ id: i, seat: `${i}A`, status: "free" })));
const log = Array.from({ length: 200 }, (_, i) => `2026-12-08T06:00:${String(i % 60).padStart(2, "0")}Z INFO request ${i} ok`).join("\n");
const results = JSON.stringify({ results: Array.from({ length: 12 }, (_, i) => ({ title: `t${i}`, url: `https://x.io/${i}`, snippet: "s" })) });
const diff = "diff --git a/x.py b/x.py\n@@ -1 +1 @@\n-a\n+b";

describe("trimKind", () => {
  it("tells the four kinds apart, and leaves small or plain outputs alone", () => {
    expect([trimKind(rows), trimKind(log), trimKind(results), trimKind(diff)]).toEqual(["json_array", "log", "search_results", "git_diff"]);
    expect(trimKind('{"seat":"12C","status":"changed"}')).toBeUndefined();
    expect(trimKind("Your seat is now 12C.")).toBeUndefined();
  });
});

describe("estimateTokenWaste", () => {
  it("counts tool outputs in OpenAI Responses, Chat Completions and Anthropic requests, each time they're sent", () => {
    const responses = {
      model: "gpt-5.2",
      input: [
        { role: "user", content: "seats?" },
        { type: "function_call_output", call_id: "c1", output: rows },
      ],
      usage: { input_tokens: 4000 },
    };
    const chat = { model: "gpt-4.1", messages: [{ role: "tool", tool_call_id: "c2", content: log }], usage: { prompt_tokens: 3000 } };
    const anthropic = { model: "claude-sonnet-5", messages: [{ role: "user", content: [{ type: "tool_result", tool_use_id: "c3", content: [{ type: "text", text: "Done." }] }] }] };
    const trace = [responses, responses, chat, anthropic].map((r) => JSON.stringify(r)).join("\n");
    const w = estimateTokenWaste(trace);
    expect(w).toMatchObject({ requests: 4, tool_outputs: 4, reported_input_tokens: 11000 });
    expect(w.trimmable_tokens.json_array).toBe(2 * Math.ceil(rows.length / 4));
    expect(w.trimmable_tokens.log).toBe(Math.ceil(log.length / 4));
    expect(w.trimmable_total).toBe(w.trimmable_tokens.json_array + w.trimmable_tokens.log);
    expect(w.share_pct).toBeCloseTo((w.trimmable_total / 11000) * 100, 0);
  });

  it("reads JSON embedded in log lines, and says what it needs when it finds nothing", () => {
    expect(estimateTokenWaste(`06:00:01 sent ${JSON.stringify({ messages: [{ role: "tool", content: diff }] })}`).trimmable_tokens.git_diff).toBeGreaterThan(0);
    expect(estimateTokenWaste("nothing here").note).toMatch("No tool outputs found");
  });
});
