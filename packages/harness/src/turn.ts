// Read one agent turn from an adapter's stdout: protocol messages until
// waiting, done or error. Lines that aren't protocol are kept as logs.
import { endsTurn, parseAdapterLine, type FromAdapter } from "@agent-playground/core";

export interface AgentTurn {
  messages: FromAdapter[];
  logs: string[];
  /** False if the stream ended before the adapter ended its turn (it crashed or exited). */
  complete: boolean;
}

export async function readTurn(lines: AsyncIterator<string>): Promise<AgentTurn> {
  const turn: AgentTurn = { messages: [], logs: [], complete: false };
  for (let next = await lines.next(); !next.done; next = await lines.next()) {
    const message = parseAdapterLine(next.value);
    if (!message) {
      turn.logs.push(next.value);
      continue;
    }
    turn.messages.push(message);
    if (endsTurn(message)) return { ...turn, complete: true };
  }
  return turn;
}
