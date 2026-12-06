// Adapter protocol: JSON Lines over stdin/stdout, one adapter process per conversation.
import { z } from "zod";

/** Harness → adapter. */
export const ToAdapter = z.object({ type: z.literal("user"), text: z.string() });

/** Adapter → harness. A turn is any number of agent/step lines ended by waiting, done or error. */
export const FromAdapter = z.discriminatedUnion("type", [
  z.object({ type: z.literal("agent"), text: z.string() }),
  z.object({ type: z.literal("step"), name: z.string(), detail: z.unknown().optional() }),
  z.object({ type: z.literal("waiting") }),
  z.object({ type: z.literal("done") }),
  z.object({ type: z.literal("error"), message: z.string() }),
]);

export type ToAdapter = z.infer<typeof ToAdapter>;
export type FromAdapter = z.infer<typeof FromAdapter>;

/** Parse one line from an adapter. Returns null for a line that isn't valid protocol (logged as agent output by the harness). */
export function parseAdapterLine(line: string): FromAdapter | null {
  try {
    const parsed = FromAdapter.safeParse(JSON.parse(line));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Messages that end the agent's turn. */
export const endsTurn = (m: FromAdapter) => m.type === "waiting" || m.type === "done" || m.type === "error";
