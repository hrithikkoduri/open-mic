// The agent's own process logs (its `start:` services, e.g. a backend server) for a window of time, so a crash
// inside the agent shows up in results with its traceback, for the judge and for Claude Code to fix.
import type { RuntimeLike } from "./shell.ts";

/** Health-check access lines say nothing and drown the rest. */
const NOISE = /"GET \/(health|healthz|ready|livez)[^"]*"|GET \/(health|healthz|ready|livez) /;

export function cleanProcessLog(raw: string, maxLines = 60, maxChars = 6000): string {
  const lines = raw.split("\n").filter((l) => l.trim() && !NOISE.test(l) && !l.includes("-- No entries --"));
  return lines.slice(-maxLines).join("\n").slice(-maxChars);
}

export async function processLogs(rt: RuntimeLike, fromMs: number, toMs: number): Promise<string> {
  const since = Math.floor(fromMs / 1000) - 1;
  const until = Math.ceil(toMs / 1000) + 1;
  const r = await rt.exec(["sh", "-c", `journalctl -u 'open-mic-start-*' --since @${since} --until @${until} --no-pager -o short-iso 2>/dev/null`], { timeoutSecs: 30 });
  return cleanProcessLog(r.stdoutText);
}
