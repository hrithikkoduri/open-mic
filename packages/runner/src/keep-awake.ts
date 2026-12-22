// The idle watchdog (open-mic keep-awake, a systemd unit on the playground computer). Runta's own idle suspend is on for
// both computers (IDLE_SUSPEND_SECS, playground-computer.ts), but Runta counts only calls from outside as activity: a round or Claude Code working
// with nobody calling in would be frozen mid-task (FRICTION "suspend-and-wakeup works"). So while something here is
// actually working, this calls in from outside every few minutes: a request to the playground computer's own public port
// (the watch page) and an exec on the agent computer. Once it has all gone quiet, it stops calling, and Runta suspends
// both computers: they stop billing for compute. Opening the watch link, open-mic connect or the next round wakes them.
import { execFileSync } from "node:child_process";
import type { PlaygroundRef } from "@open-mic/core";
import { localProgressLink, pinnedAgentComputer, TMUX_SESSION } from "@open-mic/runta";
import { Runta } from "@runta/runta-sdk";
import { readState, runnerAlive } from "./state.ts";

/** Nothing working for this long counts as quiet: the watchdog stops calling in. */
export const QUIET_MS = 15 * 60_000;
/** How often to call in while busy: well inside Runta's IDLE_SUSPEND_SECS. */
export const PING_EVERY_MS = 4 * 60_000;

export interface Signals {
  now: number;
  /** A round's runner process is alive. */
  roundRunning: boolean;
  /** Last time Claude Code's pane printed anything (ms), from tmux. */
  lastWindowActivity?: number;
}

/** Why the computers should stay awake now, or undefined when it is all quiet. */
export function busyBecause(s: Signals, quietMs = QUIET_MS): string | undefined {
  if (s.roundRunning) return "a round is running";
  if (s.lastWindowActivity && s.now - s.lastWindowActivity < quietMs) return "Claude Code is working";
  return undefined;
}

/** tmux's last-activity time of Claude Code's window, in ms; undefined when it isn't running. */
function windowActivity(): number | undefined {
  try {
    const secs = Number(execFileSync("tmux", ["display", "-p", "-t", TMUX_SESSION, "#{window_activity}"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim());
    return secs > 0 ? secs * 1000 : undefined;
  } catch {
    return undefined;
  }
}

function signals(pg: PlaygroundRef): Signals {
  let roundRunning = false;
  try {
    const state = readState(pg, { budget_usd: 0 }); // only its status is read
    roundRunning = state.status === "running" && runnerAlive(state.runner_pid);
  } catch {
    // no state yet
  }
  return { now: Date.now(), roundRunning, lastWindowActivity: windowActivity() };
}

/** One call in from outside to each computer. A failure is logged and tried again next time. */
async function callIn(log: (s: string) => void) {
  const link = localProgressLink();
  if (link) await fetch(link.url.replace(/\/?(\?.*)?$/, `/api/state?t=${link.token}`)).catch((e) => log(`watch page: ${(e as Error).message}`));
  const agent = pinnedAgentComputer();
  if (!agent) return;
  try {
    // RUNTA_TOKEN is a stub here: Runta's gateway swaps in the real one, for this agent computer's paths only.
    const rt = await new Runta({ token: process.env.RUNTA_TOKEN ?? "stub" }).runtimes.get(agent.id);
    if (String(rt.cachedInfo.status) === "running") await rt.exec("true", { timeoutSecs: 20 });
  } catch (e) {
    log(`agent computer: ${(e as Error).message}`);
  }
}

export async function keepAwake(pg: PlaygroundRef, log: (s: string) => void = console.log): Promise<never> {
  let was: string | undefined = "starting";
  for (;;) {
    const why = busyBecause(signals(pg));
    if (why !== was) log(why ? `awake: ${why}` : "quiet: letting Runta suspend both computers");
    was = why;
    if (why) await callIn(log);
    await new Promise((r) => setTimeout(r, PING_EVERY_MS));
  }
}
