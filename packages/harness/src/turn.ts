// Read one agent turn from an adapter's stdout: protocol messages until
// waiting, done or error. Lines that aren't protocol are kept as logs.
import { endsTurn, parseAdapterLine, type FromAdapter } from "@agent-playground/core";
import type { LineSource } from "./lines.ts";

export interface AgentTurn {
  messages: FromAdapter[];
  logs: string[];
  /** How the turn ended: the adapter ended it, the adapter exited mid-turn, or the time ran out. */
  ended: "turn_end" | "exited" | "timeout";
}

export async function readTurn(source: LineSource, timeoutMs: number): Promise<AgentTurn> {
  const deadline = Date.now() + timeoutMs;
  const messages: FromAdapter[] = [];
  const logs: string[] = [];
  for (;;) {
    const next = await source.next(deadline - Date.now());
    if (next.kind === "end") return { messages, logs, ended: "exited" };
    if (next.kind === "timeout") return { messages, logs, ended: "timeout" };
    const message = parseAdapterLine(next.line);
    if (!message) {
      logs.push(next.line);
      continue;
    }
    messages.push(message);
    if (endsTurn(message)) return { messages, logs, ended: "turn_end" };
  }
}
