// The sample: a recorded run played back in the studio, so the whole thing can be seen without a session of your own.
// Nothing here is live: a message is shown but not sent, and the forms save nothing.
import { useCallback, useMemo } from "react";
import { Pause, Play } from "./icons.tsx";
import { SAMPLE_REPO, SAMPLE_WATCH, sampleAudit, sampleReport, sampleRun } from "./sample.ts";
import type { Driver, Session } from "./sessions.ts";
import { StudioView } from "./Studio.tsx";
import { useReplay } from "./use-replay.ts";

export function SampleStudio({ session, driver, onLeave }: { session: Session; driver: Driver; onLeave(): void }) {
  const run = useMemo(() => sampleRun(session.playground), [session.playground]);
  const replay = useReplay(run, session.opensAt ?? 0, session.holds);
  const done = replay.at >= 0.999;
  const loadDoc = useCallback(async (id: string) => (id === "audit" ? (replay.at > 0.03 ? sampleAudit : undefined) : done ? sampleReport(run) : undefined), [replay.at > 0.03, done, run]);
  const onRunta = replay.at > 0.12;
  // The sample that waits for you waits at its plan, until it is confirmed or played on.
  const confirm = Boolean(session.holds) && !replay.playing && replay.at <= (session.opensAt ?? 0);
  return (
    <StudioView
      repo={SAMPLE_REPO}
      agent="Triage Agent"
      name={session.playground}
      driver={driver}
      run={run}
      now={replay.now}
      finished={session.kind === "finished"}
      todos={confirm ? [{ text: "Confirm the plan" }] : []}
      forms={[]}
      confirm={confirm}
      watch={onRunta ? { url: "/demo-watch/index.html", link: SAMPLE_WATCH } : undefined}
      barExtra={
        <div className="sample-bar" title="This is a recorded run, played back">
          <button onClick={replay.toggle} aria-label={replay.playing ? "Pause" : "Play"}>
            {replay.playing ? <Pause size={13} /> : <Play size={13} />}
          </button>
          <span>Sample run</span>
          <input type="range" min={0} max={1000} value={Math.round(replay.at * 1000)} onChange={(e) => replay.seek(Number(e.target.value) / 1000)} aria-label="Where in the run" />
        </div>
      }
      terminal={<div className="terminal-note">The agent's own terminal shows here. The sample run has none.</div>}
      onSubmit={async () => ({ ok: false, refused: "This is the sample run: nothing is saved." })}
      onConfirm={async () => replay.toggle()}
      onOpenLink={(url) => window.open(url, "_blank")}
      loadDoc={loadDoc}
      onLeave={onLeave}
    />
  );
}
