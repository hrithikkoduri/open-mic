// Open Mic's studio. Two places: the lobby (a repo's sessions) and the studio (one session: the conversation with the
// agent beside the stage). In the app both are live, asked of the CLI (live.ts). In a browser tab, and from the lobby's
// "sample run", it shows a recorded run instead (sample.ts).
import { useCallback, useEffect, useRef, useState } from "react";
import { LeaveSheet } from "./Leave.tsx";
import { checkMachine, initialRepo, initialSession, inApp, listSessions, pickRepo } from "./live.ts";
import { LiveStudio } from "./LiveStudio.tsx";
import { Lobby } from "./Lobby.tsx";
import { SAMPLE_REPO, sampleSessions } from "./sample.ts";
import { SampleStudio } from "./SampleStudio.tsx";
import { Setup } from "./Setup.tsx";
import type { Driver, Session } from "./sessions.ts";

type View = { at: "lobby" } | { at: "live"; session: Session } | { at: "sample-lobby" } | { at: "sample"; session: Session };
const REFRESH_MS = 15_000;

export function App() {
  const [repo, setRepo] = useState<string>();
  const [driver, setDriver] = useState<Driver>(() => (localStorage.getItem("open-mic.driver") as Driver | null) ?? "claude");
  // A computer that was ready last time opens straight on its sessions; it is checked again behind them.
  const [settingUp, setSettingUp] = useState(() => (inApp ? localStorage.getItem("open-mic.ready") !== "1" : new URLSearchParams(window.location.search).has("setup")));
  const [shuttingDown, setShuttingDown] = useState(false);
  useEffect(() => {
    if (!inApp || settingUp) return;
    void checkMachine(true).then(
      (m) => {
        if (m.ready) return;
        localStorage.removeItem("open-mic.ready");
        setSettingUp(true);
      },
      () => undefined,
    );
    // once, at start
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [sessions, setSessions] = useState<Session[]>();
  const [note, setNote] = useState<string>();
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [view, setView] = useState<View>(() => {
    const want = new URLSearchParams(window.location.search).get("session");
    const sample = sampleSessions.find((s) => s.playground === want);
    return sample ? { at: "sample", session: sample } : inApp ? { at: "lobby" } : { at: "sample-lobby" };
  });

  // The repo the app was started in, else the one it had last time.
  useEffect(() => {
    if (!inApp) return setRepo("");
    void initialRepo().then((given) => setRepo(given ?? localStorage.getItem("open-mic.repo") ?? ""));
  }, []);
  useEffect(() => localStorage.setItem("open-mic.driver", driver), [driver]);
  useEffect(() => {
    if (repo) localStorage.setItem("open-mic.repo", repo);
  }, [repo]);

  // Only the newest question's answer counts: a slower answer about another repo must not land over it.
  const asked = useRef(0);
  const load = useCallback(async () => {
    if (!repo) return;
    const mine = ++asked.current;
    try {
      const got = await listSessions(repo, driver);
      if (mine !== asked.current) return;
      setSessions(got.sessions);
      setNote(got.driver === null ? "Neither Claude Code nor Codex is installed on this Mac." : got.notes.join(" ") || undefined);
    } catch (err) {
      if (mine !== asked.current) return;
      setSessions((s) => s ?? []);
      setNote(String(err).replace(/^.*open-mic: /s, ""));
    }
  }, [repo, driver]);
  // Started in a session (Open Mic <repo> <playground>): open it once its repo's sessions are known.
  const [wanted, setWanted] = useState<string | null>(null);
  useEffect(() => {
    if (inApp) void initialSession().then(setWanted);
  }, []);
  useEffect(() => {
    const session = wanted && sessions?.find((s) => s.playground === wanted);
    if (!session) return;
    setWanted(null);
    setView({ at: "live", session });
  }, [wanted, sessions]);
  const inLobby = view.at === "lobby";
  useEffect(() => {
    if (!inApp || !inLobby) return;
    setSessions(undefined);
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [load, inLobby]);

  const leaveLive = useCallback(
    (session: Session) => (problem?: string) => {
      if (problem && session.playground) setProblems((p) => ({ ...p, [session.playground!]: problem }));
      setView({ at: "lobby" });
    },
    [],
  );

  if (settingUp)
    return (
      <Setup
        onReady={() => {
          if (inApp) localStorage.setItem("open-mic.ready", "1");
          setSettingUp(false);
        }}
      />
    );
  if (repo === undefined) return null;
  if (view.at === "sample") return <SampleStudio key={view.session.index} session={view.session} driver={driver} onLeave={() => setView(inApp ? { at: "lobby" } : { at: "sample-lobby" })} />;
  if (view.at === "live") return <LiveStudio key={`${repo}:${view.session.index}:${view.session.playground}`} repo={repo} session={view.session} driver={driver} onLeave={leaveLive(view.session)} />;
  if (view.at === "sample-lobby")
    return (
      <>
        <Lobby
          repo={SAMPLE_REPO}
          sessions={sampleSessions}
          driver={driver}
          onDriver={setDriver}
          onOpen={(session) => setView({ at: "sample", session })}
          sample
          onLeaveSample={inApp ? () => setView({ at: "lobby" }) : undefined}
          onShutdown={inApp ? undefined : () => setShuttingDown(true)}
        />
        {shuttingDown && <LeaveSheet repo={SAMPLE_REPO} what="shutdown" onClose={() => setShuttingDown(false)} onDone={() => setShuttingDown(false)} />}
      </>
    );
  return (
    <>
      <Lobby
        repo={repo}
        sessions={sessions}
        driver={driver}
        note={note}
        problems={problems}
        onDriver={setDriver}
        onOpen={(session) => {
          const name = session.playground;
          if (name) setProblems((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== name)));
          setView({ at: "live", session });
        }}
        onPickRepo={async () => {
          const picked = await pickRepo();
          if (picked) setRepo(picked);
        }}
        onRefresh={() => void load()}
        onSample={() => setView({ at: "sample-lobby" })}
        onShutdown={repo ? () => setShuttingDown(true) : undefined}
      />
      {shuttingDown && (
        <LeaveSheet
          repo={repo}
          what="shutdown"
          onClose={() => setShuttingDown(false)}
          onDone={() => {
            setShuttingDown(false);
            void load();
          }}
        />
      )}
    </>
  );
}
