// The zero-signup audit's token-waste estimate (SPEC §5.7): from a trace or request log the user already has, how many
// tokens go to tool outputs of the kinds Runta's token saving trims (large JSON arrays, logs, search results, git
// diffs). An estimate (4 characters ≈ 1 token) and an upper bound: what Runta actually trims is measured exactly only in
// the playground's token-saving check (decision 24). A tool output counts each time a request carries it, because a
// conversation sends its whole history again with every request.

export type TrimKind = "json_array" | "log" | "search_results" | "git_diff";

export interface TokenWaste {
  /** Requests found (objects with messages/input/contents). */
  requests: number;
  tool_outputs: number;
  tool_output_tokens: number;
  trimmable_tokens: Record<TrimKind, number>;
  trimmable_total: number;
  /** Input tokens the trace itself reports (usage blocks), when it has them. */
  reported_input_tokens?: number;
  /** Trimmable tokens as a share of the input tokens the trace reports, else of all tool-output tokens. */
  share_pct: number;
  note: string;
}

const tokens = (s: string) => Math.ceil(s.length / 4);
const LOG_LINE = /^\s*(\[?\d{4}-\d{2}-\d{2}[T ]|\[?\d{2}:\d{2}:\d{2}|\[?(?:TRACE|DEBUG|INFO|WARN|WARNING|ERROR|FATAL)\b)/;

function arrayIn(value: unknown, min: number): unknown[] | undefined {
  if (Array.isArray(value)) return value.length >= min ? value : undefined;
  if (value && typeof value === "object") for (const v of Object.values(value)) if (Array.isArray(v) && v.length >= min) return v;
  return undefined;
}

/** Which kind of trimmable output a tool output is, if any. */
export function trimKind(text: string): TrimKind | undefined {
  if (/^diff --git |^@@ -\d/m.test(text)) return "git_diff";
  try {
    const items = arrayIn(JSON.parse(text), 10);
    if (items) {
      const looksLikeResults = items.every((i) => i && typeof i === "object" && ("url" in i || "link" in i) && ("title" in i || "snippet" in i));
      return looksLikeResults ? "search_results" : "json_array";
    }
  } catch {
    // not JSON
  }
  const lines = text.split("\n");
  if (lines.length >= 20 && lines.filter((l) => LOG_LINE.test(l)).length >= lines.length / 2) return "log";
  return undefined;
}

const asText = (c: unknown): string | undefined =>
  typeof c === "string"
    ? c
    : Array.isArray(c)
      ? c.map((p) => (typeof p === "string" ? p : p && typeof p === "object" && "text" in p ? String((p as { text: unknown }).text) : "")).join("\n")
      : undefined;

/** Tool outputs in any JSON: OpenAI Responses (function_call_output), Chat Completions (role tool), Anthropic (tool_result). */
function walk(value: unknown, found: { outputs: string[]; requests: number; input: number }) {
  if (Array.isArray(value)) return value.forEach((v) => walk(v, found));
  if (!value || typeof value !== "object") return;
  const o = value as Record<string, unknown>;
  if (Array.isArray(o.messages) || Array.isArray(o.input) || Array.isArray(o.contents)) found.requests++;
  const out = o.type === "function_call_output" ? asText(o.output) : o.role === "tool" ? asText(o.content) : o.type === "tool_result" ? asText(o.content) : undefined;
  if (out !== undefined) found.outputs.push(out);
  const usage = o.usage as Record<string, unknown> | undefined;
  if (usage && typeof usage === "object")
    found.input += Number(usage.input_tokens ?? usage.prompt_tokens ?? 0) + Number(usage.cache_read_input_tokens ?? 0) + Number(usage.cache_creation_input_tokens ?? 0);
  for (const [k, v] of Object.entries(o)) if (k !== "usage") walk(v, found);
}

/** Parses JSON, JSON Lines, or a log with JSON on some lines. */
function parse(text: string): unknown[] {
  try {
    return [JSON.parse(text)];
  } catch {
    return text.split("\n").flatMap((line) => {
      const start = line.indexOf("{");
      if (start < 0) return [];
      try {
        return [JSON.parse(line.slice(start))];
      } catch {
        return [];
      }
    });
  }
}

export function estimateTokenWaste(text: string): TokenWaste {
  const found = { outputs: [] as string[], requests: 0, input: 0 };
  for (const v of parse(text)) walk(v, found);
  const trimmable: Record<TrimKind, number> = { json_array: 0, log: 0, search_results: 0, git_diff: 0 };
  for (const o of found.outputs) {
    const kind = trimKind(o);
    if (kind) trimmable[kind] += tokens(o);
  }
  const all = found.outputs.reduce((s, o) => s + tokens(o), 0);
  const total = Object.values(trimmable).reduce((a, b) => a + b, 0);
  const base = found.input || all;
  return {
    requests: found.requests,
    tool_outputs: found.outputs.length,
    tool_output_tokens: all,
    trimmable_tokens: trimmable,
    trimmable_total: total,
    ...(found.input && { reported_input_tokens: found.input }),
    share_pct: base ? Math.round((total / base) * 1000) / 10 : 0,
    note: found.outputs.length
      ? "Estimate: 4 characters ≈ 1 token, and an upper bound on what Runta's token saving trims. The playground's token-saving check measures it exactly."
      : "No tool outputs found: the trace needs the requests the agent sent (OpenAI Responses or Chat Completions, or Anthropic Messages, as JSON or JSON Lines).",
  };
}
