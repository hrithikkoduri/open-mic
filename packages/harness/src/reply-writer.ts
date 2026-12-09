// Asks a cheap LLM to write one fake-service reply from a service brief (SPEC §5.3).
// Runs on the agent computer with a "stub" key; Runta's gateway swaps in the real one.
import type { ServiceBrief } from "@agent-playground/core";
import type { LlmCaller } from "./llm-call.ts";

export interface ReplyRequest {
  brief: ServiceBrief;
  /** What is true for this service in the current task. */
  facts?: string;
  method: string;
  path: string;
  body: string;
  /** This request was answered in an earlier round and the plan asks for variation: write a different reply. */
  vary?: boolean;
}

export interface WrittenReply {
  status: number;
  body: unknown;
  /** The LLM provider's request id, so these tokens are reported apart from the agent's. */
  provider_request_id?: string;
}

export type ReplyWriter = (request: ReplyRequest) => Promise<WrittenReply>;

export function replyPrompt({ brief, facts, method, path, body, vary }: ReplyRequest): string {
  return [
    `You are the "${brief.name}" service, answering one HTTP request from an AI agent under test.`,
    `What the service does: ${brief.about}`,
    `Reply format: ${brief.reply_format}`,
    facts ? `What is true in this test: ${facts}` : "Nothing specific is set for this test; answer plausibly and consistently.",
    "Answer as the real service would: correct status code, realistic body, errors when the request is wrong or asks for something that doesn't exist.",
    ...(vary
      ? ["This same request was answered in an earlier test round. Write a different realistic reply this time (other values, amounts, order or extra records), still true to everything stated above."]
      : []),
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

/** Writes the reply with the playground's own LLM (llmCaller: OpenAI or OpenAI-compatible), as JSON matching replySchema. */
export function llmReplyWriter({ model, call }: { model: string; call: LlmCaller }): ReplyWriter {
  return async (request) => {
    const answer = await call({
      model,
      instructions: "Write the fake service's reply to the HTTP request below.",
      input: [{ role: "user", content: replyPrompt(request) }],
      max_output_tokens: 4000,
      schema: { name: "service_reply", schema: replySchema },
    });
    if (!answer.text) throw new Error("reply writer: no text in the model's answer");
    const parsed = JSON.parse(answer.text) as { status: number; body_json: string };
    return { status: parsed.status, body: JSON.parse(parsed.body_json), provider_request_id: answer.provider_request_id };
  };
}
