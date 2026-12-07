// What the runner asks the harness, through `apl-harness` (run with Runta exec) and a Unix socket.
import { z } from "zod";

export const HarnessRequest = z.discriminatedUnion("op", [
  z.object({ op: z.literal("health") }),
  z.object({ op: z.literal("start"), task_id: z.string().min(1) }),
  z.object({ op: z.literal("send"), conversation_id: z.string(), text: z.string(), timeout_s: z.number().positive().max(1800).default(120) }),
  z.object({ op: z.literal("stop"), conversation_id: z.string() }),
]);
export type HarnessRequest = z.input<typeof HarnessRequest>;

export type HarnessResponse = { ok: true; [key: string]: unknown } | { ok: false; error: string };

export const DEFAULT_SOCKET = "/run/agent-playground/harness.sock";
