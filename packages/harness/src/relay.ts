// The pretend services answer on the agent computer, but what plays them (the user's own coding agent) is on the playground
// computer, which this one can't call. So a question waits here until the runner over there fetches it and brings
// the answer back.
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import type { LlmCallRequest, LlmCaller, LlmCallResult } from "./llm-call.ts";

export interface Asked {
  id: string;
  request: z.infer<typeof LlmCallRequest>;
}

export interface Relay {
  /** Asks, and waits for the answer. */
  ask: LlmCaller;
  /** The questions nobody has fetched yet; waits up to `waitMs` for one. */
  fetch(waitMs: number): Promise<Asked[]>;
  /** The answer to one, or why there is none. False: nobody waits for it any more. */
  answer(id: string, answer: { text: string } | { error: string }): boolean;
}

const ANSWER_WITHIN_MS = 150_000;

export function createRelay(withinMs = ANSWER_WITHIN_MS): Relay {
  let fresh: Asked[] = [];
  const waiting = new Map<string, { done(r: LlmCallResult): void; fail(e: Error): void }>();
  const fetchers = new Set<() => void>();
  const take = () => {
    const taken = fresh.filter((a) => waiting.has(a.id));
    fresh = [];
    return taken;
  };
  return {
    ask: (request) =>
      new Promise((done, fail) => {
        const id = randomUUID();
        const timer = setTimeout(() => {
          waiting.delete(id);
          fail(new Error("nobody answered for the pretend service in time"));
        }, withinMs);
        const settle =
          <T>(f: (x: T) => void) =>
          (x: T) => (clearTimeout(timer), waiting.delete(id), f(x));
        waiting.set(id, { done: settle(done), fail: settle(fail) });
        fresh.push({ id, request });
        for (const wake of fetchers) wake();
      }),
    fetch: (waitMs) =>
      new Promise((resolve) => {
        if (fresh.length) return resolve(take());
        const wake = () => {
          clearTimeout(timer);
          fetchers.delete(wake);
          resolve(take());
        };
        const timer = setTimeout(wake, waitMs);
        fetchers.add(wake);
      }),
    answer(id, answer) {
      const w = waiting.get(id);
      if (!w) return false;
      if ("text" in answer) w.done({ text: answer.text });
      else w.fail(new Error(answer.error));
      return true;
    },
  };
}
