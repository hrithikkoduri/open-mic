// Open Mic's studio. Two places: the lobby (a repo's sessions) and the studio (one session: the conversation with the
// agent beside the stage). Until it is wired to live runs it opens on a sample: a real recorded run (sample.ts).
import { useMemo, useState } from "react";
import { Lobby } from "./Lobby.tsx";
import { SAMPLE_REPO, sampleRun, sampleSessions } from "./sample.ts";
import type { Driver, Session } from "./sessions.ts";
import { Studio } from "./Studio.tsx";

export function App() {
  const [open, setOpen] = useState<Session | undefined>(() => {
    const want = new URLSearchParams(window.location.search).get("session");
    return sampleSessions.find((s) => s.playground === want);
  });
  const [driver, setDriver] = useState<Driver>("claude");
  const run = useMemo(() => sampleRun(open?.playground), [open?.playground]);
  return open ? (
    <Studio key={open.index} repo={SAMPLE_REPO} session={open} run={run} driver={driver} onLeave={() => setOpen(undefined)} />
  ) : (
    <Lobby repo={SAMPLE_REPO} sessions={sampleSessions} driver={driver} onDriver={setDriver} onOpen={setOpen} />
  );
}
