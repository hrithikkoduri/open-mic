// What the coding agent running behind did, one line as it starts a part and one as it is done (state/behind.jsonl), so
// the user can watch it: which user it played and what they said, what it answered for a service, how it judged.
import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { stateDir, type PlaygroundRef } from "./playgrounds.ts";
import { type BehindNote, redact } from "./watch.ts";

export const behindFile = (pg: PlaygroundRef) => join(stateDir(pg), "behind.jsonl");
/** The page asks for the whole run every couple of seconds: only the newest parts travel with it. */
const SHOWN = 200;
/** A part that never finished (its round was stopped) stops counting as under way after this long. */
const GONE_MS = 4 * 60_000;
const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Its answer in the words worth showing: the message, the reply, or the reason; and for the judge, whether it passed. */
export function saidOf(part: BehindNote["part"], text: string): Pick<BehindNote, "said" | "pass"> {
  try {
    const a = JSON.parse(text) as { message?: string; reason?: string; checks?: Array<{ status: string }>; status?: unknown; body?: unknown };
    if (part === "user" && typeof a.message === "string") return { said: short(a.message, 1000) };
    if (part === "judge" && a.checks) return { said: short(a.reason ?? "", 1000), pass: a.checks.length > 0 && a.checks.every((c) => c.status === "met") };
    if (part === "service" && a.status !== undefined) return { said: short(`${a.status} ${typeof a.body === "string" ? a.body : JSON.stringify(a.body)}`, 1000) };
  } catch {
    // plain words: shown as they are
  }
  return { said: short(text, 1000) };
}

/** Notes one part from its start to its end. The record never gets in the way of the test: what can't be written is left out. */
export function noteBehind(pg: PlaygroundRef, part: Pick<BehindNote, "part" | "who" | "what" | "task_id">) {
  const id = randomUUID();
  const from = Date.now();
  const write = (line: object) => {
    try {
      mkdirSync(stateDir(pg), { recursive: true });
      appendFileSync(behindFile(pg), JSON.stringify({ id, ...line }) + "\n");
    } catch {
      // a full disk is the round's to report
    }
  };
  write({ at: new Date(from).toISOString(), ...part });
  return {
    done: (text: string) => write({ ms: Date.now() - from, ...saidOf(part.part, text) }),
    failed: (error: string) => write({ ms: Date.now() - from, error: short(error, 500) }),
  };
}

export function readBehind(pg: PlaygroundRef, now = Date.now()): BehindNote[] {
  if (!existsSync(behindFile(pg))) return [];
  const notes = new Map<string, BehindNote>();
  for (const line of readFileSync(behindFile(pg), "utf8").split("\n")) {
    if (!line) continue;
    try {
      const part = JSON.parse(line) as BehindNote;
      notes.set(part.id, { ...notes.get(part.id), ...part });
    } catch {
      // a line still being written
    }
  }
  return [...notes.values()].slice(-SHOWN).map((n) => ({
    ...n,
    ...(n.said && { said: redact(n.said) }),
    ...(n.what && { what: redact(n.what) }),
    ...(n.ms === undefined && now - Date.parse(n.at) > GONE_MS && { ms: 0, error: "stopped before it was done" }),
  }));
}
