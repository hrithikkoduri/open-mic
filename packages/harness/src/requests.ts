// What the runner asks the harness, through `open-mic-harness` (run with Runta exec) and a Unix socket.
import { z } from "zod";
import { LlmCallRequest } from "./llm-call.ts";

export const HarnessRequest = z.discriminatedUnion("op", [
  z.object({ op: z.literal("health") }),
  z.object({ op: z.literal("start"), task_id: z.string().min(1) }),
  z.object({ op: z.literal("send"), conversation_id: z.string(), text: z.string(), timeout_s: z.number().positive().max(1800).default(120) }),
  z.object({ op: z.literal("stop"), conversation_id: z.string() }),
  /** One LLM call for the runner's simulated user or judge (llm-call.ts). */
  LlmCallRequest.extend({ op: z.literal("llm") }),
  /** What the pretend services wait to have answered (relay.ts); waits a while for something. */
  z.object({ op: z.literal("asked"), wait_s: z.number().min(0).max(60).default(10) }),
  /** The answer to one of those, or why there is none. */
  z.object({ op: z.literal("answer"), id: z.string(), text: z.string().optional(), error: z.string().optional() }),
  /** Send saved agent LLM requests again, as they were, and return the provider's counts (replay.ts). */
  z.object({ op: z.literal("replay"), ids: z.array(z.string().min(1)).max(5000) }),
  /** Read saved agent LLM requests, conversation by conversation, and name the token waste in them (waste.ts). Nothing is sent anywhere. */
  z.object({
    op: z.literal("waste"),
    conversations: z.array(z.object({ key: z.string(), ids: z.array(z.string().min(1)).max(2000), sent: z.number().optional(), cached: z.number().optional() })).max(500),
  }),
]);
export type HarnessRequest = z.input<typeof HarnessRequest>;

export type HarnessResponse = { ok: true; [key: string]: unknown } | { ok: false; error: string };

export const DEFAULT_SOCKET = "/run/open-mic/harness.sock";
