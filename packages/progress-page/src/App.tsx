// The watch page (SPEC §5.6): one screen where the whole run can be followed. Claude Code's session and the test
// conversation side by side, the round's tests below them, the score on the left, the changes on the right.
import { useMemo, useRef, useState } from "react";
import type { WatchRun } from "@open-mic/core";
import { Mark, Out } from "./face.tsx";
import { ChatPane } from "./panes/ChatPane.tsx";
import { ClaudePane } from "./panes/ClaudePane.tsx";
import { Tiles } from "./panes/Tiles.tsx";
import { Changes } from "./rails/Changes.tsx";
import { DiffDrawer } from "./rails/DiffDrawer.tsx";
import { Economics } from "./rails/Economics.tsx";
import { Scoreboard } from "./rails/Scoreboard.tsx";
import { useClock } from "./replay.ts";
import { Timeline } from "./Timeline.tsx";
import { follow as nextFollow, prepare, snapshot, STAGES, type Follow, type PairView } from "./view.ts";

const TABS = [
  ["claude", "Claude Code"],
  ["chat", "Conversation"],
  ["tiles", "Tests"],
  ["score", "Score"],
  ["changes", "Changes"],
] as const;

export function App({ run, offset }: { run: WatchRun; offset?: number }) {
  const model = useMemo(() => prepare(run), [run]);
  const clock = useClock(run, offset);
  const snap = snapshot(model, clock.now);
  /** A test the viewer picked; without one the page follows whoever is talking. */
  const [pinned, setPinned] = useState<string>();
  const [pinnedRound, setPinnedRound] = useState<number>();
  const [diff, setDiff] = useState<{ sha: string; path?: string }>();
  // ?tokens in the address opens the page on the token economics, so that view can be linked to.
  const [economics, setEconomics] = useState(() => new URLSearchParams(window.location.search).has("tokens"));
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("claude");

  const all = snap.rounds.flatMap((r) => r.pairs);
  const picked = pinned ? all.find((p) => p.key === pinned) : undefined;
  // A live page stays on a test that just ended long enough to read its verdict; a replay is driven by its own clock.
  const followed = useRef<Follow>({});
  const lead = snap.live ?? snap.latest;
  if (!clock.recorded) followed.current = nextFollow(followed.current, all, lead, Date.now());
  const shown = clock.recorded ? lead : (all.find((p) => p.key === followed.current.key) ?? lead);
  const view = picked ?? shown;
  const round = snap.rounds.find((r) => r.n === (picked?.round ?? pinnedRound ?? shown?.round)) ?? snap.current;
  const commit = diff && snap.commits.find((c) => c.sha === diff.sha);

  const pick = (p: PairView) => {
    setPinned(p.key);
    setTab("chat");
  };
  const follow = () => {
    setPinned(undefined);
    setPinnedRound(undefined);
  };
  const showRound = (n: number) => {
    setPinned(undefined);
    setPinnedRound(n === snap.current?.n ? undefined : n);
  };

  return (
    <div className="app" data-tab={tab} data-recorded={clock.recorded || undefined}>
      <header className="top">
        <div className="brand">
          <Mark />
          <span className="word">
            <b>OPEN</b> <b>MIC</b>
          </span>
        </div>
        <div className="crumb">
          <code>{run.playground}</code>
          <span>testing</span>
          <code>{run.repo}</code>
        </div>
        <ol className="stages">
          {STAGES.map((s, i) => (
            <li key={s} data-state={i < snap.stage || snap.phase.key === "done" ? "done" : i === snap.stage ? "now" : "next"}>
              {s}
            </li>
          ))}
        </ol>
        <div className="top-right">
          <span className="pill phase" data-phase={snap.phase.key}>
            <i className="dot" />
            {snap.phase.label}
          </span>
          {snap.pr && (
            <a className="btn" href={snap.pr.url} target="_blank" rel="noreferrer">
              Pull request #{snap.pr.number}
              <Out />
            </a>
          )}
        </div>
      </header>

      <nav className="tabs" aria-label="Sections">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </nav>

      <aside className="rail left" data-area="score">
        <Scoreboard snap={snap} model={model} shown={round} onRound={showRound} onPick={pick} onEconomics={() => setEconomics(true)} />
      </aside>

      <main className="stage">
        <ClaudePane snap={snap} model={model} onDiff={(sha) => setDiff({ sha })} />
        <ChatPane view={view} model={model} now={snap.now} total={round?.pairs.length ?? 0} pinned={Boolean(picked) && picked !== shown} onFollow={follow} />
        <Tiles rounds={snap.rounds} round={round} selected={view?.key} onPick={pick} onRound={showRound} />
      </main>

      <aside className="rail right" data-area="changes">
        <Changes snap={snap} model={model} onDiff={(sha, path) => setDiff({ sha, path })} />
      </aside>

      {clock.recorded && <Timeline clock={clock} model={model} snap={snap} />}
      {economics && (
        <Economics
          snap={snap}
          model={model}
          onPick={(p) => {
            setEconomics(false);
            pick(p);
          }}
          onClose={() => setEconomics(false)}
        />
      )}
      {commit && <DiffDrawer commit={commit} path={diff?.path} onPath={(path) => setDiff({ sha: commit.sha, path })} onClose={() => setDiff(undefined)} />}
    </div>
  );
}
