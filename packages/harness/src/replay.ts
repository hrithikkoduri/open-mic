// The token-saving check's measurement (SPEC §5.5): send the agent's own LLM requests again, exactly as they were,
// and read the provider's token counts. Run once with Runta's token saving off and once on, the only difference
// between the two is what token saving trimmed. Replies are capped at a few tokens: token saving changes the input,
// so the reply's content doesn't matter. Requests go to the real host name, so they pass through our counting proxy
// and Runta's gateway (key swap, token saving) like the agent's did.
import { readFileSync } from "node:fs";
import { type SavedRequest } from "./llm-proxy.ts";
import { readUsage, type CountedCall, type LlmApi } from "./llm-usage.ts";

export interface ReplayResult {
  /** The original request's provider id. */
  id: string;
  status: number;
  model?: string;
  api?: LlmApi;
  usage?: CountedCall["usage"];
  /** Why there are no counts: not found, an error reply, or a reply without usage. */
  note?: string;
}

/** The same request, asking for a short, non-streamed reply. Everything the input is made of stays as it was. */
export function shortReply(api: string, body: string, maxOutputTokens: number): string {
  const json = JSON.parse(body) as Record<string, unknown>;
  delete json.stream;
  delete json.stream_options;
  if (api === "openai_responses") json.max_output_tokens = maxOutputTokens;
  else if (api === "openai_chat") json["max_tokens" in json ? "max_tokens" : "max_completion_tokens"] = maxOutputTokens;
  else if (api === "anthropic_messages") json.max_tokens = maxOutputTokens;
  return JSON.stringify(json);
}

/** The latest saved request for each id. */
export function savedRequests(file: string): Map<string, SavedRequest> {
  let text = "";
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return new Map();
  }
  const out = new Map<string, SavedRequest>();
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const r = JSON.parse(line) as SavedRequest;
      out.set(r.id, r);
    } catch {
      // a line cut off mid-write
    }
  }
  return out;
}

export async function replay(file: string, ids: string[], maxOutputTokens = 16, send: typeof fetch = fetch): Promise<ReplayResult[]> {
  const saved = savedRequests(file);
  const results: ReplayResult[] = [];
  for (const id of ids) {
    const r = saved.get(id);
    if (!r) {
      results.push({ id, status: 0, note: "request not saved" });
      continue;
    }
    const auth: Record<string, string> = r.api === "anthropic_messages" ? { "x-api-key": "stub" } : { authorization: "Bearer stub" };
    try {
      const res = await send(`https://${r.host}${r.path}`, { method: "POST", headers: { ...r.headers, ...auth }, body: shortReply(r.api, r.body, maxOutputTokens) });
      const text = await res.text();
      const { usage, model } = readUsage(r.api as LlmApi, res.headers.get("content-type") ?? "", text);
      results.push({ id, status: res.status, api: r.api as LlmApi, ...(model && { model }), ...(usage ? { usage } : { note: res.ok ? "no usage in reply" : text.slice(0, 300) }) });
    } catch (err) {
      results.push({ id, status: 0, note: (err as Error).message });
    }
  }
  return results;
}
