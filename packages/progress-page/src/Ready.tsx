// The list of what gets the agent ready (ready.ts): what is done, what is going on now with its time running, what is next.
import { useEffect, useState } from "react";
import { Check } from "./face.tsx";
import { lasted, type ReadyStep } from "./ready.ts";

/** `now`: the moment shown. `live`: it is really now, so the clock runs on by itself. `paused`: it waits for the user. */
export function Ready({ steps, now, live, paused = false }: { steps: ReadyStep[]; now: number; live: boolean; paused?: boolean }) {
  const [tick, setTick] = useState(0);
  useEffect(() => setTick(0), [now]);
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => setTick((t) => t + 1000), 1000);
    return () => clearInterval(timer);
  }, [live, now]);
  return (
    <ol className="ready">
      {steps.map((s) => (
        <li key={s.key} data-state={s.state}>
          <span className="ready-mark">{s.state === "done" ? <Check /> : s.state === "now" && !paused ? <i className="ready-spin" /> : <i className="ready-dot" />}</span>
          <span className="ready-what">
            {s.label}
            {s.doing && !paused && <em key={s.doing}>{s.doing}</em>}
          </span>
          {s.state === "now" && !paused && s.since !== undefined && Number.isFinite(s.since) && <time>{lasted(now + tick - s.since)}</time>}
        </li>
      ))}
    </ol>
  );
}
