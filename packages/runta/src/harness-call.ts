// One request to the harness on the agent computer: `open-mic-harness <op>` there, through Runta exec. Big requests (a
// whole conversation) go in on stdin.
import { HARNESS_PATH, HARNESS_SOCKET } from "./agent-computer.ts";
import type { RuntimeLike } from "./shell.ts";

export async function call<T>(rt: RuntimeLike, op: string, body?: object): Promise<T> {
  const r = await rt.exec(["node", HARNESS_PATH, op, ...(body ? ["-"] : []), "--socket", HARNESS_SOCKET], { timeoutSecs: 1900, ...(body && { stdin: JSON.stringify(body) }) });
  let reply: Record<string, unknown>;
  try {
    reply = JSON.parse(r.stdoutText || "{}");
  } catch {
    throw new Error(`harness ${op}: unreadable reply: ${(r.stdoutText || r.stderrText).slice(0, 300)}`);
  }
  if (!reply.ok) throw new Error(`harness ${op}: ${String(reply.error ?? r.stderrText).slice(0, 500)}`);
  return reply as T;
}
