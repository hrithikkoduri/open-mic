// Who plays the simulated users, the judge and the pretend services of a playground, and how the pretend services on the
// agent computer reach them (harness relay.ts).
import { type Plan, playgroundDriver, type PlaygroundRef, playersOn } from "@open-mic/core";
import type { Asked } from "@open-mic/harness";
import { askCodingAgent } from "./coding-agent-llm.ts";
import type { Driver } from "./drivers.ts";
import { call } from "./harness-call.ts";
import type { RuntimeLike } from "./shell.ts";

/** The coding agent that plays them: the one the playground was started with. Undefined: the plan names models of its own. */
export const playersOf = (pg: PlaygroundRef, plan: Pick<Plan, "simulator" | "judge" | "llm">): Driver | undefined =>
  playersOn(plan) === "coding_agent" ? (playgroundDriver(pg) ?? "claude") : undefined;

const WAIT_S = 10;

async function answer(rt: RuntimeLike, driver: Driver, { id, request }: Asked, ask: typeof askCodingAgent) {
  const reply = await ask(driver, request).then(
    ({ text }) => ({ text }),
    (err: Error) => ({ error: err.message }),
  );
  await call(rt, "answer", { id, ...reply });
}

/** Does `work` (the agent taking its turn), and answers for the pretend services while it goes on. */
export async function answeringServices<T>(rt: RuntimeLike, driver: Driver, work: () => Promise<T>, ask = askCodingAgent): Promise<T> {
  let over = false;
  const serve = async () => {
    while (!over) {
      try {
        const { asked } = await call<{ asked: Asked[] }>(rt, "asked", { wait_s: WAIT_S });
        // Each on its own: an agent may call several services at once. One fetched as the turn ends is still answered.
        for (const a of asked) void answer(rt, driver, a, ask).catch(() => undefined); // the asker gives up by itself, and says so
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
