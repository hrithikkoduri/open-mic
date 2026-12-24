// Who plays the simulated users, the judge and the pretend services of a playground, and how the pretend services on the
// agent computer reach them (harness relay.ts).
import { type BehindNote, noteBehind, type Plan, playgroundDriver, type PlaygroundRef, playersOn } from "@open-mic/core";
import type { Asked } from "@open-mic/harness";
import { askCodingAgent, type CodingAgentAnswer, type CodingAgentCall } from "./coding-agent-llm.ts";
import { call } from "./harness-call.ts";
import type { RuntimeLike } from "./shell.ts";

/** The coding agent that plays them, and the record of what it does as them. */
export interface Players {
  /** The task whose test is running now. */
  on(taskId: string): void;
  ask(call: CodingAgentCall & { as?: { part: BehindNote["part"]; who: string; what?: string } }): Promise<CodingAgentAnswer>;
}

/** The one the playground was started with. Undefined: the plan names models of its own. */
export function playersOf(pg: PlaygroundRef, plan: Pick<Plan, "simulator" | "judge" | "llm">, ask = askCodingAgent): Players | undefined {
  if (playersOn(plan) !== "coding_agent") return undefined;
  const driver = playgroundDriver(pg) ?? "claude";
  let task_id: string | undefined;
  return {
    on: (id) => void (task_id = id),
    async ask({ as, ...call }) {
      const note = as && noteBehind(pg, { ...as, ...(task_id && { task_id }) });
      try {
        const answer = await ask(driver, call);
        note?.done(answer.text);
        return answer;
      } catch (err) {
        note?.failed((err as Error).message);
        throw err;
      }
    },
  };
}

const WAIT_S = 10;

async function answer(rt: RuntimeLike, players: Players, { id, request }: Asked) {
  const reply = await players.ask(request).then(
    ({ text }) => ({ text }),
    (err: Error) => ({ error: err.message }),
  );
  await call(rt, "answer", { id, ...reply });
}

/** Does `work` (the agent taking its turn), and answers for the pretend services while it goes on. */
export async function answeringServices<T>(rt: RuntimeLike, players: Players, work: () => Promise<T>): Promise<T> {
  let over = false;
  const serve = async () => {
    while (!over) {
      try {
        const { asked } = await call<{ asked: Asked[] }>(rt, "asked", { wait_s: WAIT_S });
        // Each on its own: an agent may call several services at once. One fetched as the turn ends is still answered.
        for (const a of asked) void answer(rt, players, a).catch(() => undefined); // the asker gives up by itself, and says so
      } catch {
        await new Promise((r) => setTimeout(r, 1000)); // the line dropped for a moment
      }
    }
  };
  void serve();
  try {
    return await work();
  } finally {
    over = true;
  }
}
