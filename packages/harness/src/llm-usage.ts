// Reads token usage from an LLM provider's reply, as plain JSON or as a server-sent-events stream.
// Output uses the same field names as Runta's usage events, so packages/core/src/usage.ts prices both alike.
export type LlmApi = "openai_responses" | "openai_chat" | "anthropic_messages" | "other";

export interface CountedCall {
  at: string;
  host: string;
  path: string;
  api: LlmApi;
  status: number;
  model?: string;
  provider_request_id?: string;
  usage?: { input_tokens: number; output_tokens: number; cache_read_input_tokens: number; cache_creation_input_tokens: number };
  /** Why no usage was found (an error reply, or a reply shape we don't read). */
  note?: string;
}

export function apiFor(host: string, path: string): LlmApi {
  if (host === "api.anthropic.com" && path.startsWith("/v1/messages")) return "anthropic_messages";
  if (path.includes("/responses")) return "openai_responses";
  if (path.includes("/chat/completions")) return "openai_chat";
  return "other";
}

type Usage = NonNullable<CountedCall["usage"]>;
const n = (v: unknown) => (typeof v === "number" ? v : 0);

/** One usage object in its provider's own shape → our shape. OpenAI counts cached tokens inside input; Anthropic doesn't. */
function fromProvider(api: LlmApi, u: Record<string, unknown> | undefined): Usage | undefined {
  if (!u) return undefined;
  if (api === "openai_chat") {
    const details = (u.prompt_tokens_details ?? {}) as Record<string, unknown>;
    return { input_tokens: n(u.prompt_tokens), output_tokens: n(u.completion_tokens), cache_read_input_tokens: n(details.cached_tokens), cache_creation_input_tokens: 0 };
  }
  if (api === "anthropic_messages") {
    return { input_tokens: n(u.input_tokens), output_tokens: n(u.output_tokens), cache_read_input_tokens: n(u.cache_read_input_tokens), cache_creation_input_tokens: n(u.cache_creation_input_tokens) };
  }
  const details = (u.input_tokens_details ?? {}) as Record<string, unknown>;
  return { input_tokens: n(u.input_tokens), output_tokens: n(u.output_tokens), cache_read_input_tokens: n(details.cached_tokens), cache_creation_input_tokens: 0 };
}

/** Usage and model from a whole reply body. */
export function readUsage(api: LlmApi, contentType: string, body: string): { usage?: Usage; model?: string } {
  if (contentType.includes("text/event-stream")) return readStream(api, body);
  try {
    const json = JSON.parse(body) as Record<string, unknown>;
    return { usage: fromProvider(api, json.usage as Record<string, unknown>), model: json.model as string | undefined };
  } catch {
    return {};
  }
}

function readStream(api: LlmApi, body: string): { usage?: Usage; model?: string } {
  let usage: Usage | undefined;
  let model: string | undefined;
  for (const line of body.split("\n")) {
    if (!line.startsWith("data:")) continue;
    let event: Record<string, unknown>;
    try {
      event = JSON.parse(line.slice(5).trim()) as Record<string, unknown>;
    } catch {
      continue; // "[DONE]" and the like
    }
    if (api === "openai_responses" && event.type === "response.completed") {
      const response = event.response as Record<string, unknown>;
      usage = fromProvider(api, response.usage as Record<string, unknown>);
      model = response.model as string;
    } else if (api === "openai_chat" && event.usage) {
      usage = fromProvider(api, event.usage as Record<string, unknown>);
      model = event.model as string;
    } else if (api === "anthropic_messages" && event.type === "message_start") {
      const message = event.message as Record<string, unknown>;
      usage = fromProvider(api, message.usage as Record<string, unknown>);
      model = message.model as string;
    } else if (api === "anthropic_messages" && event.type === "message_delta" && usage) {
      // message_delta carries the final output count (and, on newer API versions, final input counts).
      const delta = fromProvider(api, event.usage as Record<string, unknown>)!;
      usage = { ...usage, output_tokens: delta.output_tokens, ...(delta.input_tokens && { input_tokens: delta.input_tokens }) };
    }
  }
  return { usage, model };
}
