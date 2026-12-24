// Open Mic's desktop app. Three places: home (the agents, their audits and sessions), one agent's audit, and the studio of
// one session. In the app all three are live, asked of the CLI (live.ts). In a browser tab there is no CLI: it shows the
// sample instead.
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Home, type Agent } from "./Home.tsx";
import { LeaveSheet } from "./Leave.tsx";
import { Arrival } from "./Arrival.tsx";
import { addAgent, checkMachine, inApp, initialRepo, initialSession, listAgents, onArrival, pickRepo } from "./live.ts";
import { LiveAudit } from "./LiveAudit.tsx";
import { LiveStudio, type Which } from "./LiveStudio.tsx";
import { Setup } from "./Setup.tsx";
import type { Driver } from "./sessions.ts";

const Sample = lazy(() => import("./Sample.tsx"));

type View =
  | { at: "home" }
  | { at: "audit"; folder: string; /** What the coding agent starts with: reading it, or the website's audit. */ begin?: "read" | "pick-up"; note?: string }
  | ({ at: "session"; folder: string } & Which);
const REFRESH_MS = 15_000;

function LiveApp({ driver, onDriver }: { driver: Driver; onDriver(d: Driver): void }) {
  const [agents, setAgents] = useState<Agent[]>();
  const [note, setNote] = useState<string>();
  const [view, setView] = useState<View>({ at: "home" });
  const [shuttingDown, setShuttingDown] = useState(false);
  /** Why a session couldn't be opened, by folder and playground: shown on its row until it is tried again. */
  const [refused, setRefused] = useState<Record<string, string>>({});

  // Only the newest look counts: a slower one must not land over it.
  const asked = useRef(0);
  const load = useCallback(async () => {
    const mine = ++asked.current;
    try {
      const got = await listAgents();
      if (mine !== asked.current) return;
      setAgents(got.agents);
      setNote(got.notes.join(" ") || undefined);
    } catch (err) {
      if (mine !== asked.current) return;
      setAgents((had) => had ?? []);
      setNote((err as Error).message);
    }
  }, []);
  // Every place shows the list's facts, so it is looked at again on each move, and now and then while at home.
  useEffect(() => {
    void load();
    if (view.at !== "home") return;
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [load, view]);

  /**
   * Adds an agent and opens it. With an audit from open-mic.dev, the coding agent carries on from that; one that has never
   * been read is read at once. `site`: the user came from its audit there, so a site out of reach is worth saying.
   */
  const add = useCallback(async (what: ({ folder: string } | { link: string }) & { site?: string }): Promise<string | undefined> => {
    try {
      const { folder, website } = await addAgent(what);
      const got = await listAgents();
      asked.current++;
      setAgents(got.agents);
      const audited = Boolean(got.agents.find((a) => a.folder === folder)?.audit);
      const missed = what.site && !audited ? "The website's audit couldn't be fetched, so your coding agent reads the code here instead." : undefined;
      setView({ at: "audit", folder, begin: website === "brought" ? "pick-up" : audited ? undefined : "read", note: missed });
    } catch (err) {
      return (err as Error).message;
    }
  }, []);

  // Sent here by an audit on open-mic.dev.
  const [arrived, setArrived] = useState<string>();
  useEffect(() => onArrival(setArrived), []);
  const accept = async (what: { folder: string } | { link: string }) => {
    const why = await add({ ...what, site: arrived! });
    if (!why) setArrived(undefined);
    return why;
  };
  const arrival = arrived && (
    <Arrival
      repo={arrived}
      leaves={view.at === "session"}
      onOpen={() => accept({ link: `github.com/${arrived}` })}
      onFolder={async () => {
        const folder = await pickRepo();
        return folder ? accept({ folder }) : undefined;
      }}
      onClose={() => setArrived(undefined)}
    />
  );

  // Started in a repo (Open Mic <repo> [<playground>]), or updated from the version that knew one repo at a time.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      const [repo, playground] = [await initialRepo(), await initialSession()];
      const before = localStorage.getItem("open-mic.repo");
      localStorage.removeItem("open-mic.repo");
      const folder = repo ?? before;
      if (!folder) return;
      const known = (await addAgent({ folder }).catch(() => undefined))?.folder;
      await load();
      if (!known || !repo) return;
      const session = playground ? (await listAgents()).agents.find((a) => a.folder === known)?.sessions.find((s) => s.playground === playground) : undefined;
      setView(session ? { at: "session", folder: known, session } : { at: "audit", folder: known });
    })();
  }, [load]);

  const agent = view.at === "home" ? undefined : agents?.find((a) => a.folder === view.folder);
  /** From a session, back is always home. With a problem, its row says why it didn't open. */
  const leave = useCallback((folder: string, playground: string | undefined, problem?: string) => {
    if (problem && playground) setRefused((all) => ({ ...all, [`${folder}:${playground}`]: problem }));
    else if (problem) setNote(problem);
    setView({ at: "home" });
  }, []);
  const open = (folder: string, session: Agent["sessions"][number]) => {
    setRefused((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== `${folder}:${session.playground}`)));
    setView({ at: "session", folder, session });
  };

  if (view.at === "session") {
    const which: Which = view.session ? { session: view.session } : { finding: view.finding! };
    return (
      <>
        <SessionView
          key={`${view.folder}:${view.session?.playground ?? view.finding}`}
          folder={view.folder}
          agent={agent?.name ?? view.folder.split("/").pop()!}
          which={which}
          driver={driver}
          leave={leave}
        />
        {arrival}
      </>
    );
  }
  if (view.at === "audit" && agent)
    return (
      <>
        <LiveAudit
          key={agent.folder}
          agent={agent}
          driver={driver}
          begin={view.begin}
          note={view.note}
          onTest={(finding) => setView({ at: "session", folder: agent.folder, finding })}
          onOpen={(session) => open(agent.folder, session)}
          onBack={() => setView({ at: "home" })}
          onShutdown={() => setShuttingDown(true)}
        />
        {shuttingDown && <LeaveSheet repo={agent.folder} what="shutdown" onClose={() => setShuttingDown(false)} onDone={() => (setShuttingDown(false), void load())} />}
        {arrival}
      </>
    );
  return (
    <>
      <Home
        agents={agents?.map((a) => ({ ...a, sessions: a.sessions.map((s) => ({ ...s, problem: refused[`${a.folder}:${s.playground}`] ?? s.problem })) }))}
        note={note}
        driver={driver}
        onDriver={onDriver}
        onAudit={(a) => setView({ at: "audit", folder: a.folder })}
        onSession={(a, s) => open(a.folder, s)}
        onLink={(link) => add({ link })}
        onFolder={async () => {
          const folder = await pickRepo();
          return folder ? add({ folder }) : undefined;
        }}
      />
      {arrival}
    </>
  );
}

/** One session; its way back is kept steady, since opening depends on it. */
function SessionView({ folder, agent, which, driver, leave }: { folder: string; agent: string; which: Which; driver: Driver; leave(folder: string, playground?: string, problem?: string): void }) {
  const playground = which.session?.playground;
  const onLeave = useCallback((problem?: string) => leave(folder, playground, problem), [leave, folder, playground]);
  return <LiveStudio repo={folder} agent={agent} driver={driver} onLeave={onLeave} {...which} />;
}

export function App() {
  const [driver, setDriver] = useState<Driver>(() => (localStorage.getItem("open-mic.driver") as Driver | null) ?? "claude");
  useEffect(() => localStorage.setItem("open-mic.driver", driver), [driver]);
  // A computer that was ready last time opens straight on its agents; it is checked again behind them.
  const [settingUp, setSettingUp] = useState(() => (inApp ? localStorage.getItem("open-mic.ready") !== "1" : new URLSearchParams(window.location.search).has("setup")));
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
  if (settingUp)
    return (
      <Setup
        onReady={() => {
          if (inApp) localStorage.setItem("open-mic.ready", "1");
          setSettingUp(false);
        }}
      />
    );
  if (inApp) return <LiveApp driver={driver} onDriver={setDriver} />;
  return (
    <Suspense>
      <Sample driver={driver} onDriver={setDriver} />
    </Suspense>
  );
}
