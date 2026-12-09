// What is happening now and why (SPEC §5.10): Claude Code (show_status) and the long setup tools write it; the apl panel
// and the progress page show it, so the user always knows what is going on and the reason for it. One file per repo
// copy (the laptop's, the playground computer's), never committed.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { playgroundsRoot } from "./playgrounds.ts";

export interface Activity {
  /** What is happening, in a few plain words: "Installing your agent on its Runta computer". */
  now: string;
  /** Why, in one short line: "it runs locked down, with only its LLM reachable". */
  why?: string;
  /** A page the user must open now (connecting GitHub): the panel puts it under YOUR MOVE, so a condensed message can't hide it. */
  link?: { text: string; url: string };
  /** A multi-step job (setting up a computer): each step, its reason, and whether it is done. */
  steps?: Array<{ label: string; why?: string; done: boolean }>;
  at: string;
}

export const activityFile = (repo: string) => join(playgroundsRoot(repo), "activity.json");
/** The line commit_round adds to .gitignore so the activity file is never committed. */
export const ACTIVITY_IGNORE = ".agent-playground/activity.json";

export function writeActivity(repo: string, a: Omit<Activity, "at">): Activity {
  const full = { ...a, at: new Date().toISOString() };
  mkdirSync(dirname(activityFile(repo)), { recursive: true });
  writeFileSync(activityFile(repo), JSON.stringify(full) + "\n");
  return full;
}

export function readActivity(repo: string): Activity | undefined {
  try {
    return existsSync(activityFile(repo)) ? (JSON.parse(readFileSync(activityFile(repo), "utf8")) as Activity) : undefined;
  } catch {
    return undefined; // mid-write: the next read gets it
  }
}

/** A checklist that fills in as a job's steps run: `log(label)` marks the earlier steps done and this one current. */
export function stepLogger(repo: string, now: string, why: string, reasons: Record<string, string>) {
  const steps: NonNullable<Activity["steps"]> = [];
  return {
    log: (label: string) => {
      for (const s of steps) s.done = true;
      steps.push({ label, why: reasons[label], done: false });
      writeActivity(repo, { now, why, steps });
    },
    finish: (doneNow: string, doneWhy?: string) => {
      for (const s of steps) s.done = true;
      writeActivity(repo, { now: doneNow, why: doneWhy, steps });
    },
  };
}

/**
 * The hand-off (SPEC §5.10): setup_playground_computer writes it in the apl window once the playground computer is
 * ready, and the panel then moves Claude Code there by itself (no key to press).
 */
export const handoffFile = (repo: string) => join(playgroundsRoot(repo), "handoff.json");
export const HANDOFF_IGNORE = ".agent-playground/handoff.json";

/**
 * A move only Claude Code knows is the user's (answer its question, approve the plan): show_move writes it, the panel
 * lists it under YOUR MOVE, and show_move with done clears it. Steps the panel can see for itself (signing in, keys)
 * don't need it.
 */
export interface AgentMove {
  text: string;
  why?: string;
  at: string;
}
export const moveFile = (repo: string) => join(playgroundsRoot(repo), "move.json");
export const MOVE_IGNORE = ".agent-playground/move.json";

export function writeMove(repo: string, move: Omit<AgentMove, "at"> | undefined): AgentMove | undefined {
  if (!move) {
    if (existsSync(moveFile(repo))) rmSync(moveFile(repo));
    return undefined;
  }
  const full = { ...move, at: new Date().toISOString() };
  mkdirSync(dirname(moveFile(repo)), { recursive: true });
  writeFileSync(moveFile(repo), JSON.stringify(full) + "\n");
  return full;
}

export function readMove(repo: string): AgentMove | undefined {
  try {
    return existsSync(moveFile(repo)) ? (JSON.parse(readFileSync(moveFile(repo), "utf8")) as AgentMove) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Claude Code asking the user to confirm the plan in the panel's plan form (confirm_plan writes it and waits; the
 * panel answers in the same file).
 */
export interface PlanConfirm {
  playground: string;
  asked_at: string;
  confirmed_at?: string;
  /** The user asked for a change Claude Code has to make. */
  change_requested_at?: string;
}
export const confirmFile = (repo: string) => join(playgroundsRoot(repo), "confirm.json");
export const CONFIRM_IGNORE = ".agent-playground/confirm.json";

export function writeConfirm(repo: string, confirm: PlanConfirm | undefined) {
  if (!confirm) return void rmSync(confirmFile(repo), { force: true });
  mkdirSync(dirname(confirmFile(repo)), { recursive: true });
  writeFileSync(confirmFile(repo), JSON.stringify(confirm) + "\n");
}

export function readConfirm(repo: string): PlanConfirm | undefined {
  try {
    return existsSync(confirmFile(repo)) ? (JSON.parse(readFileSync(confirmFile(repo), "utf8")) as PlanConfirm) : undefined;
  } catch {
    return undefined; // mid-write
  }
}
