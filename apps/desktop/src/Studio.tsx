// One session: the conversation with the agent on the left, the stage on the right (Run, Plan, Changes, Documents),
// and the watch page one click away. Everything shown comes from one run (core watch.ts WatchRun) at one moment;
// SampleStudio and LiveStudio say where the run comes from.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Scoring, WatchRun } from "@open-mic/core";
import { hasReport, Report } from "@watch/report/Report.tsx";
import { ms, prepare, snapshot } from "@watch/view.ts";
import { Behind } from "./Behind.tsx";
import { ChangesTab } from "./ChangesTab.tsx";
import { Conversation } from "./Conversation.tsx";
import { DocsTab, type StudioDoc } from "./DocsTab.tsx";
import { Back, Screen } from "./icons.tsx";
import { SaveReport } from "./SaveReport.tsx";
import { LeaveMenu, LeaveSheet } from "./Leave.tsx";
import type { FormMeta, GithubStep, LeaveWhat, Submitted, Todo } from "./live.ts";
import { Place } from "./logos.tsx";
import { PlanTab } from "./PlanTab.tsx";
import { RunTab } from "./RunTab.tsx";
import { toScoring, type Measured } from "./Scored.tsx";
import type { Driver } from "./sessions.ts";
import { TestDrawer } from "./TestDrawer.tsx";
import { TopBar } from "./TopBar.tsx";
import { WatchView } from "./WatchView.tsx";

const TABS = ["Run", "Plan", "Changes", "Documents"] as const;
type Tab = (typeof TABS)[number];

/** The tab bar, with one underline that slides to the tab in use. */
function Tabs({ tab, onTab, counts, yours }: { tab: Tab; onTab(t: Tab): void; counts: Partial<Record<Tab, number>>; yours: boolean }) {
  const bar = useRef<HTMLDivElement>(null);
  const [line, setLine] = useState({ left: 0, width: 0 });
  useEffect(() => {
    const el = bar.current?.querySelector<HTMLElement>(`[data-tab="${tab}"]`);
    if (el) setLine({ left: el.offsetLeft, width: el.offsetWidth });
  }, [tab, counts.Changes, yours]);
  // ⌘1 to ⌘4 switch tabs.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (e.metaKey && n >= 1 && n <= TABS.length) {
        e.preventDefault();
        onTab(TABS[n - 1]);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onTab]);
  return (
    <div className="tabs" ref={bar} role="tablist">
      {TABS.map((t, i) => (
        <button key={t} role="tab" data-tab={t} aria-selected={t === tab} onClick={() => onTab(t)} title={`⌘${i + 1}`}>
          {t}
          {counts[t] ? <span className="count">{counts[t]}</span> : null}
          {t === "Run" && yours && tab !== "Run" && <i className="yours-dot" title="Something is yours to do" />}
        </button>
      ))}
      <i className="tab-line" style={{ transform: `translateX(${line.left}px)`, width: line.width }} />
    </div>
  );
}

interface StudioProps {
  repo: string;
  /** What the agent under test is called. */
  agent: string;
  /** The playground's name, once it has one. */
  name?: string;
  driver: Driver;
  run: WatchRun;
  /** The moment shown: now for a live session, the playhead for the sample. */
  now: number;
  /** Where the agent runs, when the app knows it (it opened the session there); else the agent's own log says. */
  where?: "laptop" | "playground";
  finished: boolean;
  todos: Todo[];
  forms: FormMeta[];
  /** How the pull request is opened, and the user's part in it. */
  github?: GithubStep;
  confirm: boolean;
  /** The user just picked what to test: its plan is being written. */
  planning?: boolean;
  /** Why the newest facts couldn't be read. */
  problem?: string;
  /** The session is moving to Runta right now. */
  moving?: boolean;
  /** The line to Runta dropped: it is being opened again, or that didn't work. The work there goes on either way. */
  line?: "back" | "lost";
  onReconnect?(): void;
  /** The watch page: what to show in the app, and the real link. */
  watch?: { url: string; link: string };
  /** Shown in the bar: the sample run's playback. */
  barExtra?: ReactNode;
  terminal: ReactNode;
  terminalNeeded?: boolean;
  /** A live session: its terminal shows until the agent has said something. */
  live?: boolean;
  /** A session that has been going, before the first look at it: nothing is known yet, so nothing is claimed. */
  loading?: boolean;
  /** Leaving stops the agent (it runs on this Mac): ask first. */
  leaveStops?: boolean;
  onSend?(text: string): void;
  onPick?(index: number): void;
  onSubmit(form: string, value: string): Promise<Submitted>;
  /** The plan as they left it: what a miss does on each measure. */
  onConfirm(scoring: Partial<Scoring>): Promise<void>;
  onOpenLink(url: string): void;
  onReopen?(): void;
  loadDoc(id: string): Promise<string | undefined>;
  /** Saves the report as a PDF in Downloads; says why when it can't. */
  onSaveReport(): Promise<string | undefined>;
  onLeave(): void;
}

export function StudioView(p: StudioProps) {
  const model = useMemo(() => prepare(p.run), [p.run]);
  const snap = useMemo(() => snapshot(model, p.now), [model, p.now]);
  const [tab, setTab] = useState<Tab>("Run");
  const [test, setTest] = useState<string | undefined>();
  const [watching, setWatching] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [ending, setEnding] = useState<LeaveWhat>();
  // What they set here goes with the confirm; until they touch it, the plan's own stands.
  const [set, setMeasures] = useState<Measured>();
  const measures = (p.confirm && set) || p.run.scoring;
  const [split, setSplit] = useState(() => Number(localStorage.getItem("open-mic.split")) || 42);
  const panes = useRef<HTMLDivElement>(null);

  const where = p.where ?? snap.where;
  const behind = useMemo(() => (p.run.behind ?? []).filter((n) => !p.run.recorded || ms(n.at) <= p.now), [p.run, p.now]);
  // How far along: what the agent's log shows, and at least what the app can see for itself.
  const stage = Math.max(snap.stage, where === "playground" ? 2 : p.run.tasks.length || p.planning ? 1 : 0);
  const lastEvent = snap.events.at(-1);
  const waiting = lastEvent?.kind === "tool" && lastEvent.tool === "Ask" && !lastEvent.answer ? lastEvent.title.replace(/^Asked you:\s*/, "") : undefined;
  const yours = p.todos.length > 0 || Boolean(waiting);
  const opened = snap.rounds.flatMap((r) => r.pairs).find((x) => x.key === test);
  // The opened test's neighbours in its round that have something to show.
  const peers = opened ? (snap.rounds.find((r) => r.n === opened.round)?.pairs.filter((x) => x.status !== "queued") ?? []) : [];
  const stepTest = useCallback(
    (by: -1 | 1) => {
      const i = peers.findIndex((x) => x.key === test);
      const next = peers[i + by];
      if (next) setTest(next.key);
    },
    [peers, test],
  );
  const closeTest = useCallback(() => setTest(undefined), []);
  const docs: StudioDoc[] = [
    { id: "audit", title: "Audit", path: ".open-mic/audit.md", pending: "Written first, before any plan" },
    {
      id: "report",
      title: "Report",
      path: p.name ? `.open-mic/${p.name}/report.md` : "report.md",
      pending: "Written when the rounds are over",
      // One from before the report had a page of its own is still there, as text.
      ...(hasReport(p.run, p.now) && {
        page: (
          <Report
            run={p.run}
            actions={<SaveReport save={p.onSaveReport} />}
            onTest={(t) => setTest(snap.rounds.find((r) => r.n === t.round)?.pairs.find((x) => x.pair.task_id === t.task_id && x.pair.persona_id === t.persona_id)?.key)}
          />
        ),
      }),
    },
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
            {p.barExtra}
            {!p.loading && (
              <span className={`phase phase-${p.finished ? "done" : yours ? "yours" : snap.phase.key}`}>
                <i />
                {p.finished ? "Finished" : yours ? "Waiting for you" : p.planning ? "Writing the plan" : snap.phase.label}
              </span>
            )}
            {p.watch && (
              <button className="btn" onClick={() => setWatching(true)} title="The live page anyone with the link can watch">
                <Screen /> Watch page
              </button>
            )}
            <LeaveMenu
              agent={p.driver === "codex" ? "Codex" : "Claude Code"}
              onRunta={where === "playground" && !p.finished}
              canFinish={Boolean(p.name) && !p.finished}
              onStepAway={p.onLeave}
              onEnd={setEnding}
            />
          </>
        }
      >
        {leaving ? (
          <span className="leave-ask">
            Leaving stops the agent on this Mac.
            <button className="btn small" onClick={p.onLeave}>
              Leave
            </button>
            <button className="btn small ghost" onClick={() => setLeaving(false)}>
              Stay
            </button>
          </span>
        ) : (
          <>
            <button className="crumb" onClick={() => (p.leaveStops ? setLeaving(true) : p.onLeave())}>
              <Back size={14} />
              Your agents
            </button>
            <span className="crumb-sep">/</span>
            <span className="crumb here" title={p.name && `Session ${p.name}`}>
              {p.agent}
            </span>
          </>
        )}
      </TopBar>
      {p.moving ? (
        <div className="notice">
          <Place at="playground" size={13} />
          <b>Moving to Runta…</b> From here the session keeps going with this app closed.
        </div>
      ) : p.line ? (
        <div className="notice">
          {p.line === "back" ? <i className="spin" /> : <Place at="playground" size={13} />}
          <b>{p.line === "back" ? "Reconnecting to Runta…" : "The connection to Runta was lost."}</b> What runs there keeps going.
          {p.line === "lost" && (
            <button className="btn small" onClick={p.onReconnect}>
              Reconnect
            </button>
          )}
        </div>
      ) : (
        p.problem && <div className="trouble">{p.problem}</div>
      )}

      <div className="studio" ref={panes} style={{ "--split": `${split}%` } as React.CSSProperties}>
        <Conversation
          events={snap.events}
          now={p.now}
          driver={p.driver}
          where={where}
          waiting={Boolean(waiting)}
          terminal={p.terminal}
          terminalNeeded={p.terminalNeeded}
          quiet={Boolean(p.live) && snap.events.length === 0}
          behind={
            p.run.played_free && where === "playground" && !p.loading
              ? { thread: <Behind notes={behind} model={model} now={p.now} agent={p.driver === "codex" ? "Codex" : "Claude Code"} />, busy: behind.some((n) => n.ms === undefined) }
              : undefined
          }
          onSend={p.onSend}
          onPick={p.onPick}
        />
        <div className="divider" onPointerDown={drag} />
        <section className="stage">
          <Tabs tab={tab} onTab={setTab} counts={{ Changes: snap.commits.length }} yours={yours} />
          <div className="stage-body" key={tab}>
            {tab === "Run" && p.loading && (
              <div className="opening catching-up">
                <i className="spin big" />
                <b>Catching up with the session</b>
              </div>
            )}
            {tab === "Run" && !p.loading && (
              <RunTab
                run={p.run}
                snap={snap}
                where={where}
                stage={stage}
                waiting={waiting}
                finished={p.finished}
                todos={p.todos}
                forms={p.forms}
                github={p.github}
                confirm={p.confirm}
                measures={measures}
                onMeasures={setMeasures}
                planning={p.planning}
                live={Boolean(p.live)}
                watch={p.watch?.link}
                onWatch={() => setWatching(true)}
                actions={{
                  submit: p.onSubmit,
                  github: (what) => p.onSubmit(`github:${what}`, JSON.stringify({ playground: p.name, pr: snap.pr?.url })),
                  confirmPlan: () => p.onConfirm(toScoring(measures ?? [])),
                  showPlan: () => setTab("Plan"),
                  answer: () => document.querySelector<HTMLTextAreaElement>(".composer textarea")?.focus(),
                  open: p.onOpenLink,
                  reopen: p.onReopen,
                }}
                onOpenTest={setTest}
              />
            )}
            {tab === "Plan" && <PlanTab run={p.run} model={model} measures={measures} onMeasures={p.confirm ? setMeasures : undefined} />}
            {tab === "Changes" && <ChangesTab commits={snap.commits} branch={p.run.branch} drafts={snap.drafts} />}
            {tab === "Documents" && <DocsTab docs={docs} load={p.loadDoc} />}
          </div>
          <TestDrawer p={opened} agent={p.agent} place={opened ? `${peers.findIndex((x) => x.key === test) + 1} of ${peers.length}` : undefined} onStep={stepTest} onClose={closeTest} />
        </section>
      </div>

      {ending && <LeaveSheet repo={p.repo} what={ending} playground={p.name} onClose={() => setEnding(undefined)} onDone={p.onLeave} />}
      {watching && p.watch && <WatchView url={p.watch.url} link={p.watch.link} title={p.agent} onBack={() => setWatching(false)} onOpen={p.onOpenLink} />}
    </div>
  );
}
