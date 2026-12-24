// A real session in the studio. Opening it asks the CLI what to run (open-mic open --json); the agent then runs in a
// real terminal here (term.ts), and the studio shows what it says and does from its own log, asked again every couple
// of seconds (live.ts useStudio). When setup on the laptop finishes, the agent moves to the playground computer by
// itself, as it does in the terminal window (runner panel-app.ts autoMove).
import { useCallback, useEffect, useRef, useState } from "react";
import type { Picked } from "@open-mic/audit";
import type { WatchRun } from "@open-mic/core";
import { listSessions, openInBrowser, openSession, readDoc, saveReport, submitForm, useStudio } from "./live.ts";
import type { Driver, Opened, Session } from "./sessions.ts";
import { StudioView } from "./Studio.tsx";
import { TopBar } from "./TopBar.tsx";
import { useTerm } from "./use-term.ts";

const NOTHING_YET: WatchRun = {
  playground: "",
  repo: "",
  branch: "",
  goals: [],
  tasks: [],
  personas: [],
  played: {},
  target: 0.9,
  budget: { limit_usd: 0, spent_usd: 0 },
  rounds: [],
  claude: [],
  commits: [],
};
/** Time to read the agent's last words on the laptop before it moves (the terminal window waits the same). */
const MOVE_AFTER_MS = 4000;
const MOVE_TRIES = 3;
/** The line to Runta dropped (this Mac slept, the network went): when to try it again. After the last, the user does. */
const RECONNECT_AFTER_MS = [1500, 5000, 15_000];
/** A line that held this long was a good one: the next drop starts from the first wait again. */
const HELD_MS = 60_000;

/** `session`: one from the list. Or `picks`: a new one, on what was picked from the audit. */
export type Which = { session: Session; picks?: undefined } | { session?: undefined; picks: Picked };

export function LiveStudio({ repo, agent: agentName, session, picks, driver, onLeave }: { repo: string; agent: string; driver: Driver; onLeave(problem?: string): void } & Which) {
  const [since] = useState(() => Date.now() - 1000);
  const [opened, setOpened] = useState<Opened>();
  const [name, setName] = useState(session?.playground);
  const [movedAt, setMovedAt] = useState<string>();
  const [moving, setMoving] = useState(false);

  useEffect(() => {
    let gone = false;
    openSession(repo, session ? { index: session.index } : { picks }, driver).then(
      (o) => !gone && setOpened(o),
      (err: Error) => !gone && onLeave(err.message),
    );
    return () => {
      gone = true;
    };
  }, [repo, session?.index, picks, driver, onLeave]);

  // The agent's terminal: one for each place it runs (this Mac, then the playground computer).
  const agent = useTerm(opened, repo);

  const { answer, problem } = useStudio(repo, name, since, movedAt, opened?.watch, Boolean(opened));
  useEffect(() => {
    if (!name && answer?.playground) setName(answer.playground);
  }, [name, answer?.playground]);

  const [refused, setRefused] = useState<string>();
  /** Carries on where `find` says: on the playground's own computer. True once it is open there. */
  const goThere = useCallback(async (playground: string, find: () => Promise<Opened>) => {
    setMoving(true);
    setRefused(undefined);
    try {
      const next = await find();
      setName(playground);
      setMovedAt(new Date().toISOString());
      setOpened(next);
      return true;
    } catch (err) {
      setRefused(`Couldn't open it on Runta: ${(err as Error).message}`);
      return false;
    } finally {
      setMoving(false);
    }
  }, []);

  // Its computer was just set up: the agent moves there by itself. After a few refusals it stays here, with the reason.
  const handoff = opened?.where === "your laptop" ? answer?.handoff : undefined;
  const tries = useRef(0);
  useEffect(() => {
    if (!handoff || moving) return;
    const timer = setTimeout(async () => {
      const moved = await goThere(handoff, () => openSession(repo, { there: handoff }, driver));
      tries.current = moved ? 0 : tries.current + 1;
      if (moved || tries.current >= MOVE_TRIES) await submitForm(repo, "handoff-taken");
    }, MOVE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [handoff, moving, repo, driver, goThere]);

  /** Opens it again after its computer slept or was shut down. */
  const reopen = (playground: string) =>
    goThere(playground, async () => {
      const there = (await listSessions(repo, driver)).sessions.find((s) => s.playground === playground && (s.kind === "runta" || s.kind === "wake"));
      return openSession(repo, there ? { index: there.index } : { there: playground }, driver);
    });

  // The work goes on there whatever happens to this line, so it is simply opened again.
  const dropped = opened?.where === "the playground computer" && agent.ended && session?.kind !== "finished";
  const line = useRef({ tries: 0, since: 0 });
  const [gaveUp, setGaveUp] = useState(false);
  const again = useRef(reopen);
  again.current = reopen;
  useEffect(() => void (line.current.since = Date.now()), [opened]);
  useEffect(() => {
    if (!dropped || !name || moving) return;
    if (Date.now() - line.current.since > HELD_MS) line.current.tries = 0;
    const wait = RECONNECT_AFTER_MS[line.current.tries];
    if (wait === undefined) return setGaveUp(true);
    const timer = setTimeout(() => {
      line.current.tries++;
      void again.current(name);
    }, wait);
    return () => clearTimeout(timer);
  }, [dropped, name, moving]);
  const reconnect = () => {
    line.current.tries = 0;
    setGaveUp(false);
    if (name) void reopen(name);
  };

  const loadDoc = useCallback((id: string) => readDoc(repo, name, id, opened?.watch), [repo, name, opened?.watch]);

  if (!opened)
    return (
      <div className="window">
        <TopBar />
        <div className="opening">
          <i className="spin big" />
          <b>{session?.kind === "wake" ? `Starting ${session.playground}'s computers again` : `Opening ${session?.playground ?? "a new session"}`}</b>
          <span>{session?.kind === "wake" ? "About a minute. Same files, same watch link." : "One moment."}</span>
        </div>
      </div>
    );

  return (
    <StudioView
      repo={repo}
      agent={agentName}
      name={name}
      driver={opened.driver ?? driver}
      run={answer?.run ?? NOTHING_YET}
      now={Date.now()}
      where={opened.where === "the playground computer" ? "playground" : "laptop"}
      finished={session?.kind === "finished"}
      // Just picked: until the test has its name, there is nothing to ask of the user.
      todos={picks && !name ? [] : (answer?.todos ?? [])}
      planning={Boolean(picks) && !answer?.run.tasks.length}
      forms={answer?.forms ?? []}
      github={answer?.github}
      confirm={Boolean(answer?.confirm)}
      problem={refused ?? problem ?? opened.notes.at(-1)}
      moving={moving && opened.where === "your laptop"}
      line={dropped || (moving && opened.where !== "your laptop") ? (gaveUp ? "lost" : "back") : undefined}
      onReconnect={reconnect}
      watch={opened.watch ? { url: opened.watch, link: opened.watch } : undefined}
      terminal={<div ref={agent.slot} className="term-host" />}
      terminalNeeded={agent.needed}
      live
      loading={Boolean(session) && !answer}
      leaveStops={opened.where === "your laptop" && session?.kind !== "finished"}
      onSend={async (text) => {
        // Written while the plan waits for a yes: the agent stops waiting, and reads this first.
        if (answer?.confirm) await submitForm(repo, "plan-change");
        agent.send(text);
      }}
      onPick={(index) => agent.send(String(index + 1))}
      onSubmit={(form, value) => submitForm(repo, form, value)}
      onConfirm={async (scoring) => void (await submitForm(repo, "confirm", JSON.stringify(scoring)))}
      onOpenLink={openInBrowser}
      onReopen={name ? () => void reopen(name) : undefined}
      loadDoc={loadDoc}
      onSaveReport={() => (name ? saveReport(repo, name, opened?.watch) : Promise.resolve("The session has no name yet."))}
      onLeave={() => onLeave()}
    />
  );
}
