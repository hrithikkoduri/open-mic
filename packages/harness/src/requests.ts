// What the runner asks the harness, through `apl-harness` (run with Runta exec) and a Unix socket.
import { z } from "zod";
import { LlmCallRequest } from "./llm-call.ts";

export const HarnessRequest = z.discriminatedUnion("op", [
  z.object({ op: z.literal("health") }),
  z.object({ op: z.literal("start"), task_id: z.string().min(1) }),
  z.object({ op: z.literal("send"), conversation_id: z.string(), text: z.string(), timeout_s: z.number().positive().max(1800).default(120) }),
  z.object({ op: z.literal("stop"), conversation_id: z.string() }),
  /** One LLM call for the runner's simulated user or judge (llm-call.ts). */
  LlmCallRequest.extend({ op: z.literal("llm") }),
  /** Send saved agent LLM requests again, with short replies, and return the provider's counts (replay.ts). */
  z.object({ op: z.literal("replay"), ids: z.array(z.string().min(1)).max(5000), max_output_tokens: z.number().int().positive().max(1024).default(16) }),
]);
export type HarnessRequest = z.input<typeof HarnessRequest>;

export type HarnessResponse = { ok: true; [key: string]: unknown } | { ok: false; error: string };

export const DEFAULT_SOCKET = "/run/agent-playground/harness.sock";
