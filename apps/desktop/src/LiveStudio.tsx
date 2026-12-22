// A real session in the studio. Opening it asks the CLI what to run (open-mic open --json); the agent then runs in a
// real terminal here (term.ts), and the studio shows what it says and does from its own log, asked again every couple
// of seconds (live.ts useStudio). When setup on the laptop finishes, the agent moves to the playground computer by
// itself, as it does in the terminal window (runner panel-app.ts autoMove).
import { useCallback, useEffect, useRef, useState } from "react";
import type { WatchRun } from "@open-mic/core";
import { listSessions, openInBrowser, openSession, readDoc, submitForm, useStudio } from "./live.ts";
import type { Driver, Opened, Session } from "./sessions.ts";
import { StudioView } from "./Studio.tsx";
import { Term } from "./term.ts";
import { TopBar } from "./TopBar.tsx";

const NOTHING_YET: WatchRun = { playground: "", repo: "", branch: "", goals: [], tasks: [], personas: [], played: {}, target: 0.9, budget: { limit_usd: 0, spent_usd: 0 }, rounds: [], claude: [], commits: [] };
/** Time to read the agent's last words on the laptop before it moves (the terminal window waits the same). */
const MOVE_AFTER_MS = 4000;

export function LiveStudio({ repo, session, driver, onLeave }: { repo: string; session: Session; driver: Driver; onLeave(problem?: string): void }) {
  const [since] = useState(() => Date.now() - 1000);
  const [opened, setOpened] = useState<Opened>();
  const [name, setName] = useState(session.playground);
  const [movedAt, setMovedAt] = useState<string>();
  const [needed, setNeeded] = useState(false);
  const [moving, setMoving] = useState(false);
  const term = useRef<Term>(undefined);
  const slot = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let gone = false;
    openSession(repo, session.index, driver).then(
      (o) => !gone && setOpened(o),
      (err: Error) => !gone && onLeave(err.message),
    );
    return () => {
      gone = true;
    };
  }, [repo, session.index, driver, onLeave]);

  // The agent's terminal: one for each place it runs (this Mac, then the playground computer).
  useEffect(() => {
    if (!opened || !slot.current) return;
    const t = new Term(slot.current);
    term.current = t;
    t.onWaiting = setNeeded;
    void t.start(opened.left, repo);
    return () => {
      t.close();
      term.current = undefined;
      setNeeded(false);
    };
  }, [opened, repo]);

  const { answer, problem } = useStudio(repo, name, since, movedAt, opened?.watch, Boolean(opened));
  useEffect(() => {
    if (!name && answer?.playground) setName(answer.playground);
  }, [name, answer?.playground]);

  /** Opens the playground where its work now is: on the playground computer. */
  const goToRunta = useCallback(
    async (playground: string) => {
      setMoving(true);
      try {
        const there = (await listSessions(repo, driver)).sessions.find((s) => s.playground === playground && (s.kind === "runta" || s.kind === "wake"));
        if (!there) throw new Error(`${playground} isn't on Runta yet`);
        const next = await openSession(repo, there.index, driver);
        setName(playground);
        setMovedAt(new Date().toISOString());
        setOpened(next);
      } catch {
        // stay where we are: the next look tries again
      }
      setMoving(false);
    },
    [repo, driver],
  );

  const handoff = opened?.where === "your laptop" ? answer?.handoff : undefined;
  useEffect(() => {
    if (!handoff || moving) return;
    const timer = setTimeout(async () => {
      await submitForm(repo, "handoff-taken");
      await goToRunta(handoff);
    }, MOVE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [handoff, moving, repo, goToRunta]);

  const loadDoc = useCallback((id: string) => readDoc(repo, name, id, opened?.watch), [repo, name, opened?.watch]);

  if (!opened)
    return (
      <div className="window">
        <TopBar />
        <div className="opening">
          <i className="spin big" />
          <b>{session.kind === "wake" ? `Starting ${session.playground}'s computers again` : `Opening ${session.playground ?? "a new session"}`}</b>
          <span>{session.kind === "wake" ? "About a minute. Same files, same watch link." : "One moment."}</span>
        </div>
      </div>
    );

  return (
    <StudioView
      repo={repo}
      name={name}
      driver={opened.driver ?? driver}
      run={answer?.run ?? NOTHING_YET}
      now={Date.now()}
      where={opened.where === "the playground computer" ? "playground" : "laptop"}
      finished={session.kind === "finished"}
      todos={answer?.todos ?? []}
      forms={answer?.forms ?? []}
      confirm={Boolean(answer?.confirm)}
      problem={moving ? "Moving to the playground computer on Runta…" : (problem ?? opened.notes.at(-1))}
      watch={opened.watch ? { url: opened.watch, link: opened.watch, shown: opened.watch.replace(/\?t=.*$/, "?t=…") } : undefined}
      terminal={<div ref={slot} className="term-host" />}
      terminalNeeded={needed}
      live
      leaveStops={opened.where === "your laptop" && session.kind !== "finished"}
      onSend={(text) => term.current?.send(text)}
      onPick={(index) => term.current?.send(String(index + 1))}
      onSubmit={(form, value) => submitForm(repo, form, value)}
      onConfirm={async () => void (await submitForm(repo, "confirm"))}
      onOpenLink={openInBrowser}
      onReopen={name ? () => void goToRunta(name) : undefined}
      loadDoc={loadDoc}
      onLeave={() => onLeave()}
    />
  );
}
