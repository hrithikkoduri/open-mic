// One session: the conversation with the agent on the left, the stage on the right (Run, Plan, Changes, Documents),
// and the watch page one click away. Everything shown comes from one run (core watch.ts WatchRun) at one moment.
import { useEffect, useMemo, useRef, useState } from "react";
import type { WatchRun } from "@open-mic/core";
import { prepare, snapshot } from "@watch/view.ts";
import { ChangesTab } from "./ChangesTab.tsx";
import { Conversation } from "./Conversation.tsx";
import { DocsTab, type StudioDoc } from "./DocsTab.tsx";
import { Back, Pause, Play, Screen } from "./icons.tsx";
import { PlanTab } from "./PlanTab.tsx";
import { RunTab } from "./RunTab.tsx";
import { SAMPLE_WATCH, sampleAudit, sampleReport } from "./sample.ts";
import type { Driver, Session } from "./sessions.ts";
import { TestDrawer } from "./TestDrawer.tsx";
import { TopBar } from "./TopBar.tsx";
import { useReplay } from "./use-replay.ts";
import { WatchView } from "./WatchView.tsx";

const TABS = ["Run", "Plan", "Changes", "Documents"] as const;
type Tab = (typeof TABS)[number];

/** The tab bar, with one underline that slides to the tab in use. */
function Tabs({ tab, onTab, counts }: { tab: Tab; onTab(t: Tab): void; counts: Partial<Record<Tab, number>> }) {
  const bar = useRef<HTMLDivElement>(null);
  const [line, setLine] = useState({ left: 0, width: 0 });
  useEffect(() => {
    const el = bar.current?.querySelector<HTMLElement>(`[data-tab="${tab}"]`);
    if (el) setLine({ left: el.offsetLeft, width: el.offsetWidth });
  }, [tab, counts.Changes]);
  return (
    <div className="tabs" ref={bar} role="tablist">
      {TABS.map((t) => (
        <button key={t} role="tab" data-tab={t} aria-selected={t === tab} onClick={() => onTab(t)}>
          {t}
          {counts[t] ? <span className="count">{counts[t]}</span> : null}
        </button>
      ))}
      <i className="tab-line" style={{ transform: `translateX(${line.left}px)`, width: line.width }} />
    </div>
  );
}

export function Studio({ repo, session, run, driver, onLeave }: { repo: string; session: Session; run: WatchRun; driver: Driver; onLeave(): void }) {
  const model = useMemo(() => prepare(run), [run]);
  const replay = useReplay(run, session.opensAt ?? 0, session.holds);
  const snap = useMemo(() => snapshot(model, replay.now), [model, replay.now]);
  const [tab, setTab] = useState<Tab>("Run");
  const [test, setTest] = useState<string | undefined>();
  const [watching, setWatching] = useState(false);
  const [split, setSplit] = useState(() => Number(localStorage.getItem("open-mic.split")) || 42);
  const panes = useRef<HTMLDivElement>(null);

  const lastEvent = snap.events.at(-1);
  const waiting = lastEvent?.kind === "tool" && lastEvent.tool === "Ask" ? lastEvent.title.replace(/^Asked you:\s*/, "") : undefined;
  const opened = snap.rounds.flatMap((r) => r.pairs).find((p) => p.key === test);
  const onRunta = snap.where === "playground";
  const name = session.playground ?? "New session";
  const docs: StudioDoc[] = [
    { id: "audit", title: "Audit", path: ".open-mic/audit.md", text: snap.stage >= 1 ? sampleAudit : undefined, pending: "Written first, before any plan" },
    { id: "report", title: "Report", path: `.open-mic/${run.playground}/report.md`, text: snap.pr ? sampleReport(run) : undefined, pending: "Written when the rounds are over" },
  ];

  const drag = (down: React.PointerEvent) => {
    const box = panes.current!.getBoundingClientRect();
    const move = (e: PointerEvent) => setSplit(Math.min(60, Math.max(30, ((e.clientX - box.left) / box.width) * 100)));
    const up = () => window.removeEventListener("pointermove", move);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
    down.preventDefault();
  };
  useEffect(() => localStorage.setItem("open-mic.split", String(split)), [split]);

  return (
    <div className="window">
      <TopBar
        right={
          <>
            <div className="sample-bar" title="This is a recorded run, played back">
              <button onClick={replay.toggle} aria-label={replay.playing ? "Pause" : "Play"}>
                {replay.playing ? <Pause size={13} /> : <Play size={13} />}
              </button>
              <span>Sample run</span>
              <input type="range" min={0} max={1000} value={Math.round(replay.at * 1000)} onChange={(e) => replay.seek(Number(e.target.value) / 1000)} aria-label="Where in the run" />
            </div>
            <span className={`phase phase-${snap.phase.key}`}>
              <i />
              {snap.phase.label}
            </span>
            <button className="btn" onClick={() => setWatching(true)} disabled={!onRunta} title={onRunta ? "The live page anyone with the link can watch" : "There is a watch page once the session is on Runta"}>
              <Screen /> Watch page
            </button>
          </>
        }
      >
        <button className="crumb" onClick={onLeave}>
          <Back size={14} />
          {repo.split("/").pop()}
        </button>
        <span className="crumb-sep">/</span>
        <span className="crumb here">{name}</span>
      </TopBar>

      <div className="studio" ref={panes} style={{ "--split": `${split}%` } as React.CSSProperties}>
        <Conversation
          events={snap.events}
          now={replay.now}
          driver={driver}
          where={snap.where}
          waiting={Boolean(waiting)}
          terminal={<div className="terminal-note">The agent's own terminal shows here in the app. The sample run has none.</div>}
        />
        <div className="divider" onPointerDown={drag} />
        <section className="stage">
          <Tabs tab={tab} onTab={setTab} counts={{ Changes: snap.commits.length }} />
          <div className="stage-body" key={tab}>
            {tab === "Run" && <RunTab run={run} snap={snap} waiting={waiting} finished={session.kind === "finished"} onAnswer={() => document.querySelector<HTMLTextAreaElement>(".composer textarea")?.focus()} onOpenTest={setTest} />}
            {tab === "Plan" && <PlanTab run={run} model={model} />}
            {tab === "Changes" && <ChangesTab commits={snap.commits} branch={run.branch} drafts={snap.drafts} />}
            {tab === "Documents" && <DocsTab docs={docs} />}
          </div>
          <TestDrawer p={opened} onClose={() => setTest(undefined)} />
        </section>
      </div>

      {watching && <WatchView url="/demo-watch/index.html" shown={SAMPLE_WATCH} onBack={() => setWatching(false)} />}
    </div>
  );
}
