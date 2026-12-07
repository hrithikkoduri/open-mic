// Asks a cheap LLM to write one fake-service reply from a service brief (SPEC §5.3).
// Runs on the agent computer with a "stub" key; Runta's gateway swaps in the real one.
import type { ServiceBrief } from "@agent-playground/core";

export interface ReplyRequest {
  brief: ServiceBrief;
  /** What is true for this service in the current task. */
  facts?: string;
  method: string;
  path: string;
  body: string;
}

export interface WrittenReply {
  status: number;
  body: unknown;
  /** The LLM provider's request id, so these tokens are reported apart from the agent's. */
  provider_request_id?: string;
}

export type ReplyWriter = (request: ReplyRequest) => Promise<WrittenReply>;

export function replyPrompt({ brief, facts, method, path, body }: ReplyRequest): string {
  return [
    `You are the "${brief.name}" service, answering one HTTP request from an AI agent under test.`,
    `What the service does: ${brief.about}`,
    `Reply format: ${brief.reply_format}`,
    facts ? `What is true in this test: ${facts}` : "Nothing specific is set for this test; answer plausibly and consistently.",
    "Answer as the real service would: correct status code, realistic body, errors when the request is wrong or asks for something that doesn't exist.",
    `Request: ${method} ${path}`,
    body ? `Request body: ${body}` : "Request body: (none)",
  ].join("\n");
}

const replySchema = {
  type: "object",
  additionalProperties: false,
  required: ["status", "body_json"],
  properties: {
    status: { type: "integer", description: "HTTP status code" },
    body_json: { type: "string", description: "The response body, as a JSON text" },
  },
};

/** OpenAI Responses API with a strict JSON schema. */
export function openaiReplyWriter({ model, apiKey = "stub", fetchFn = fetch }: { model: string; apiKey?: string; fetchFn?: typeof fetch }): ReplyWriter {
  return async (request) => {
    const res = await fetchFn("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ model, input: replyPrompt(request), text: { format: { type: "json_schema", name: "service_reply", strict: true, schema: replySchema } } }),
    });
    const providerRequestId = res.headers.get("x-request-id") ?? undefined;
    if (!res.ok) throw new Error(`reply writer: OpenAI ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = (await res.json()) as { output?: Array<{ type: string; content?: Array<{ type: string; text?: string }> }> };
    const text = data.output?.flatMap((o) => o.content ?? []).find((c) => c.type === "output_text")?.text;
    if (!text) throw new Error("reply writer: no text in the model's answer");
    const parsed = JSON.parse(text) as { status: number; body_json: string };
    return { status: parsed.status, body: JSON.parse(parsed.body_json), provider_request_id: providerRequestId };
  };
}
