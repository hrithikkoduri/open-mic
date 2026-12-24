// The watch page (SPEC §5.6): the conversation going on now, large, and the round's tests beside it. What Claude Code did
// and what it changed are one click away, in a drawer. Before the first round: what is getting the agent ready.
// Inside the desktop app (?in=app) the app's own bar has the name, so this one leaves it out.
import { useCallback, useMemo, useRef, useState } from "react";
import type { WatchRun } from "@open-mic/core";
import { Drawer } from "./Drawer.tsx";
import { wordmark } from "./brand.ts";
import { AgentFace, Branch, Down, Out } from "./face.tsx";
import { Before } from "./panes/Before.tsx";
import { ChatPane } from "./panes/ChatPane.tsx";
import { ClaudePane } from "./panes/ClaudePane.tsx";
import { Changes } from "./rails/Changes.tsx";
import { DiffDrawer } from "./rails/DiffDrawer.tsx";
import { Economics } from "./rails/Economics.tsx";
import { Tests } from "./rails/Tests.tsx";
import { hasReport, Report } from "./report/Report.tsx";
import { useClock } from "./replay.ts";
import { Results } from "./results/Results.tsx";
import { Timeline } from "./Timeline.tsx";
import { follow as nextFollow, ms, prepare, snapshot, type Follow, type PairView } from "./view.ts";

const asked = new URLSearchParams(window.location.search);
const inApp = asked.get("in") === "app";

/** The page's three places: who is talking now, how it is going, and what came of it. */
type Place = "live" | "results" | "report";

export function App({ run, offset }: { run: WatchRun; offset?: number }) {
  const model = useMemo(() => prepare(run), [run]);
  const clock = useClock(run, offset);
  const snap = snapshot(model, clock.now);
  /** A test the viewer picked; without one the page follows whoever is talking. */
  const [pinned, setPinned] = useState<string>();
  const [pinnedRound, setPinnedRound] = useState<number>();
  const [diff, setDiff] = useState<{ sha: string; path?: string }>();
  // ?tokens in the address opens the page on the token economics, so that view can be linked to.
  const [open, setOpen] = useState<"claude" | "changes" | "tokens" | undefined>(asked.has("tokens") ? "tokens" : undefined);
  /** What the viewer chose to see. Until they do: the conversation going on, and the report once the run is over. */
  const [chosen, setChosen] = useState<Place>();
  /** On a phone the conversation and the tests take turns. */
  const [side, setSide] = useState<"chat" | "tests">("chat");

  const all = snap.rounds.flatMap((r) => r.pairs);
  const picked = pinned ? all.find((p) => p.key === pinned) : undefined;
  // A live page stays on a test that just ended long enough to read its verdict; a replay is driven by its own clock.
  const followed = useRef<Follow>({});
  const lead = snap.live ?? snap.latest;
  if (!clock.recorded) followed.current = nextFollow(followed.current, all, lead, Date.now());
  const shown = clock.recorded ? lead : (all.find((p) => p.key === followed.current.key) ?? lead);
  const view = picked ?? shown;
  const round = snap.rounds.find((r) => r.n === (pinnedRound ?? picked?.round ?? shown?.round)) ?? snap.current;
  const commit = diff && snap.commits.find((c) => c.sha === diff.sha);
  const close = useCallback(() => setOpen(undefined), []);

  const reported = hasReport(run, snap.now);
  const place: Place = chosen === "report" && !reported ? "live" : (chosen ?? (reported ? "report" : "live"));
  const pick = (p: PairView) => {
    setPinned(p.key);
    setChosen("live");
    setSide("chat");
  };
  const follow = () => {
    setPinned(undefined);
    setPinnedRound(undefined);
  };
  /** Between tests nobody is talking: say what is going on instead. */
  const ended = snap.phase.key === "fixing" || snap.phase.key === "wrap" ? ms(run.rounds.find((r) => r.n === snap.current?.n)?.ended_at) : Number.NaN;
  const between = snap.status && ms(snap.status.at) >= ended ? snap.status : undefined;
  const changes = snap.commits.length + snap.testFixes.length;

  return (
    <div className="app" data-side={side} data-recorded={clock.recorded || undefined}>
      <header className="top">
        {!inApp && (
          <>
            <span className="brand" dangerouslySetInnerHTML={{ __html: wordmark(2) }} />
            <span className="agent-name">
              <AgentFace size={24} name={run.agent} />
              <b>{run.agent ?? run.repo}</b>
            </span>
          </>
        )}
        <span className="pill phase" data-phase={snap.phase.key}>
          <i className="dot" />
          {snap.phase.label}
        </span>
        {snap.rounds.length > 0 && (
          <nav className="places" aria-label="Show">
            {(
              [
                ["live", "Live"],
                ["results", "Results"],
                ["report", "Report"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-current={place === id || undefined}
                disabled={id === "report" && !reported}
                title={id === "report" && !reported ? "Written when the run is over" : undefined}
                onClick={() => setChosen(id)}
              >
                {label}
              </button>
            ))}
          </nav>
        )}
        <div className="top-right">
          <button type="button" className="btn" title="What Claude Code is doing" onClick={() => setOpen("claude")}>
            <span className="claude-mark">✻</span> <span>Claude Code</span>
          </button>
          <button type="button" className="btn" title="What changed" onClick={() => setOpen("changes")}>
            <Branch /> <span>Changes</span>
            {changes > 0 && <em>{changes}</em>}
          </button>
          {snap.pr && place !== "report" && (
            <a className="btn primary" href={snap.pr.url} target="_blank" rel="noreferrer">
              Pull request #{snap.pr.number}
              <Out />
            </a>
          )}
        </div>
      </header>

      {snap.rounds.length > 0 && place === "report" ? (
        <main className="page">
          <Report
            run={run}
            actions={
              // In the desktop app the report has its own place, with its own button: a page inside it can't save a file.
              !inApp && (
                <a className="btn" href="report.pdf" download>
                  <Down /> Download PDF
                </a>
              )
            }
            onTest={(t) => {
              const p = all.find((x) => x.round === t.round && x.pair.task_id === t.task_id && x.pair.persona_id === t.persona_id);
              if (p) pick(p);
            }}
          />
        </main>
      ) : snap.rounds.length > 0 && round && place === "results" ? (
        <main className="page">
          <Results run={run} snap={snap} round={round} onRound={setPinnedRound} onPick={pick} onDiff={(sha) => setDiff({ sha })} />
        </main>
      ) : snap.rounds.length > 0 ? (
        <>
          <nav className="sides" aria-label="Show">
            <button type="button" aria-pressed={side === "chat"} onClick={() => setSide("chat")}>
              Conversation
            </button>
            <button type="button" aria-pressed={side === "tests"} onClick={() => setSide("tests")}>
              Tests
            </button>
          </nav>
          <main className="stage">
            {between && (
              <button type="button" className="between" onClick={() => setOpen("claude")}>
                <i className="spinner" />
                <b>{between.now.charAt(0).toUpperCase() + between.now.slice(1)}</b>
                {between.why && <span>{between.why}</span>}
              </button>
            )}
            <ChatPane view={view} model={model} now={snap.now} total={round?.pairs.length ?? 0} pinned={Boolean(picked) && picked !== shown} onFollow={follow} />
          </main>
          <Tests snap={snap} run={run} round={round} selected={view?.key} onPick={pick} onRound={setPinnedRound} onTokens={() => setOpen("tokens")} />
        </>
      ) : (
        <Before run={run} model={model} snap={snap} live={!clock.recorded} />
      )}

      {clock.recorded && <Timeline clock={clock} model={model} snap={snap} />}
      {open === "claude" && (
        <Drawer title="What Claude Code is doing" onClose={close} held={Boolean(commit)}>
          <ClaudePane snap={snap} model={model} onDiff={(sha) => setDiff({ sha })} />
        </Drawer>
      )}
      {open === "changes" && (
        <Drawer title="What changed" onClose={close} held={Boolean(commit)}>
          <Changes snap={snap} model={model} onDiff={(sha, path) => setDiff({ sha, path })} />
        </Drawer>
      )}
      {open === "tokens" && (
        <Economics
          snap={snap}
          model={model}
          onPick={(p) => {
            close();
            pick(p);
          }}
          onClose={close}
        />
      )}
      {commit && <DiffDrawer commit={commit} path={diff?.path} onPath={(path) => setDiff({ sha: commit.sha, path })} onClose={() => setDiff(undefined)} />}
    </div>
  );
}
