// The app in a browser tab, where there is no CLI to ask: the home and audits of the sample, and its recorded run.
import { useState } from "react";
import { LeaveSheet } from "./Leave.tsx";
import { SAMPLE_REPO, sampleSessions } from "./sample.ts";
import { SampleHome } from "./SampleHome.tsx";
import { SampleStudio } from "./SampleStudio.tsx";
import type { Driver, Session } from "./sessions.ts";

export default function Sample({ driver, onDriver }: { driver: Driver; onDriver(d: Driver): void }) {
  const [session, setSession] = useState<Session | undefined>(() => sampleSessions.find((s) => s.playground === new URLSearchParams(window.location.search).get("session")));
  const [shuttingDown, setShuttingDown] = useState(false);
  if (session) return <SampleStudio key={session.index} session={session} driver={driver} onLeave={() => setSession(undefined)} />;
  return (
    <>
      <SampleHome driver={driver} onDriver={onDriver} onOpen={setSession} onShutdown={() => setShuttingDown(true)} />
      {shuttingDown && <LeaveSheet repo={SAMPLE_REPO} what="shutdown" onClose={() => setShuttingDown(false)} onDone={() => setShuttingDown(false)} />}
    </>
  );
}
