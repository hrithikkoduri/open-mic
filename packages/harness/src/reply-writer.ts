// Asks a cheap LLM to write one fake-service reply from a service brief (SPEC §5.3).
// Runs on the agent computer with a "stub" key; Runta's gateway swaps in the real one.
import type { ServiceBrief } from "@open-mic/core";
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

/**
 * How the reply is asked for. The body is JSON inside the answer, never a string holding JSON: asked to write JSON
 * inside a JSON string, the model mis-escapes quotes in the text (search results with a quoted phrase broke four
 * replies in one round, 2026-12-09). A free-form body can't go in a strict schema, so this is JSON mode.
 */
export const REPLY_INSTRUCTIONS = [
  "Write the fake service's reply to the HTTP request below.",
  'Answer with one JSON object and nothing else: {"status": <the HTTP status code, an integer>, "body": <the response body>}.',
  'The body is JSON itself (an object, an array, or a string for a plain-text reply), written directly as the value of "body": never a string that holds JSON.',
].join("\n");

/** The status and body out of the model's answer. Throws when it isn't a JSON object with a real HTTP status. */
export function parseReply(text: string): { status: number; body: unknown } {
  const [from, to] = [text.indexOf("{"), text.lastIndexOf("}")];
  const parsed = JSON.parse(from >= 0 && to > from ? text.slice(from, to + 1) : text) as { status?: unknown; body?: unknown };
  const status = Number(parsed.status);
  if (!Number.isInteger(status) || status < 100 || status > 599) throw new Error("the written reply has no HTTP status");
  let body = parsed.body ?? null;
  if (typeof body === "string" && /^\s*[[{]/.test(body)) {
    try {
      body = JSON.parse(body); // it wrote JSON in a string after all: unwrap it when it is valid
    } catch {
      // a text body stays text
    }
  }
  return { status, body };
}

/**
 * Writes the reply with the playground's own LLM (llmCaller: OpenAI or OpenAI-compatible). An answer that isn't valid
 * JSON is asked for once more, with the error; the second failure is the caller's to report.
 */
export function llmReplyWriter({ model, call }: { model: string; call: LlmCaller }): ReplyWriter {
  return async (request) => {
    const input: Array<{ role: "user" | "assistant"; content: string }> = [{ role: "user", content: replyPrompt(request) }];
    for (let attempt = 1; ; attempt++) {
      const answer = await call({ model, instructions: REPLY_INSTRUCTIONS, input, max_output_tokens: 4000, json: true, as: { part: "service", who: request.brief.name, what: `${request.method} ${request.path}` } });
      try {
        if (!answer.text) throw new Error("no text in the model's answer");
        return { ...parseReply(answer.text), provider_request_id: answer.provider_request_id };
      } catch (err) {
        if (attempt === 2) throw new Error(`reply writer: ${(err as Error).message}`);
        input.push(
          { role: "assistant", content: answer.text || "(nothing)" },
          { role: "user", content: `That could not be read: ${(err as Error).message}. Write the same reply again as one valid JSON object.` },
        );
      }
    }
  };
}
