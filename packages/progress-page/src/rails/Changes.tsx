// The right rail: what Claude Code changed. Each round's fixes land as one commit; the user's agent code comes first,
// the files the playground wrote for itself fold away below it.
import { useState } from "react";
import type { WatchCommit, WatchFile } from "@open-mic/core";
import { Branch, Chevron, Out } from "../face.tsx";
import { clock, commitBody, commitTitle, commitTotals, isPlaygroundFile, ms, type Model, type Snapshot } from "../view.ts";

/** A path for a narrow list: the file's name, and only the folder it sits in (the full path is the row's tooltip). */
export const splitPath = (path: string) => {
  const parts = path.split("/");
  const name = parts.pop() ?? path;
  return { dir: parts.length > 1 ? `…/${parts[parts.length - 1]}/` : parts.length ? `${parts[0]}/` : "", name };
};

export function FileRow({ file, active, onClick }: { file: WatchFile; active?: boolean; onClick(): void }) {
  const { dir, name } = splitPath(file.path);
  return (
    <button type="button" className="file" data-active={active || undefined} onClick={onClick} title={file.path}>
      <span className="file-s" data-s={file.status}>
        {file.status}
      </span>
      <span className="file-p">
        <span>{dir}</span>
        <b>{name}</b>
      </span>
      <span className="file-d">
        <b className="add">+{file.added}</b>
        {file.removed > 0 && <b className="del">−{file.removed}</b>}
      </span>
    </button>
  );
}

function Commit({ commit, fresh, onDiff }: { commit: WatchCommit; fresh: boolean; onDiff(sha: string, path?: string): void }) {
  const [open, setOpen] = useState(false);
  const agent = commit.files.filter((f) => !isPlaygroundFile(f.path));
  const own = commit.files.filter((f) => isPlaygroundFile(f.path));
  const totals = commitTotals(commit);
  return (
    <article className="commit" data-fresh={fresh || undefined}>
      <header>
        <b>{commitTitle(commit)}</b>
        <code>{commit.sha}</code>
      </header>
      <p className="commit-meta">
        {clock(ms(commit.at))} · {commit.files.length} files <b className="add">+{totals.added}</b> <b className="del">−{totals.removed}</b>
      </p>
      {commitBody(commit) && <p className="commit-body">{commitBody(commit)}</p>}
      {agent.length > 0 && <h4>Your agent's code</h4>}
      {agent.map((f) => (
        <FileRow key={f.path} file={f} onClick={() => onDiff(commit.sha, f.path)} />
      ))}
      {own.length > 0 && (
        <>
          <button type="button" className="fold" data-open={open || undefined} onClick={() => setOpen(!open)}>
            <Chevron />
            Playground files ({own.length})
          </button>
          {open && own.map((f) => <FileRow key={f.path} file={f} onClick={() => onDiff(commit.sha, f.path)} />)}
        </>
      )}
    </article>
  );
}

/** A fix to a test itself, made between rounds. Shown with its reason: what a test checks never changes in a run. */
function TestFix({ fix }: { fix: Snapshot["testFixes"][number] }) {
  return (
    <article className="commit testfix">
      <header>
        <b>A test was fixed before round {fix.round}</b>
      </header>
      <p className="commit-meta">{clock(ms(fix.at))} · the test's delivery, not what it checks</p>
      <p className="commit-body">{fix.why}</p>
      <ul className="testfix-what">
        {fix.what.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <p className="testfix-note">Goals, success criteria and the pass target are as you approved them.</p>
    </article>
  );
}

export function Changes({ snap, model, onDiff }: { snap: Snapshot; model: Model; onDiff(sha: string, path?: string): void }) {
  const commits = [...snap.commits].reverse();
  // Commits and test fixes in one list, newest first.
  const entries = [...commits.map((commit, i) => ({ at: ms(commit.at), commit, first: i === 0 })), ...snap.testFixes.map((fix) => ({ at: ms(fix.at), fix }))].sort((a, b) => b.at - a.at);
  return (
    <>
      <header className="rail-head">
        <h3>Changes</h3>
        <span className="branch" title={model.run.branch}>
          <Branch />
          {model.run.branch}
        </span>
      </header>
      {snap.pr && (
        <a className="pr-card" href={snap.pr.url} target="_blank" rel="noreferrer">
          <div>
            <b>Pull request #{snap.pr.number} is open</b>
            <span>The fixes and the report, ready for your review</span>
          </div>
          <Out />
        </a>
      )}
      {snap.drafts.length > 0 && (
        <article className="commit drafting">
          <header>
            <b>Not committed yet</b>
          </header>
          <p className="commit-body">Claude Code commits a round's fixes when the round ends.</p>
          {snap.drafts.map((path) => (
            <div key={path} className="file" title={path}>
              <span className="file-s" data-s="…">
                …
              </span>
              <span className="file-p">
                <span>{splitPath(path).dir}</span>
                <b>{splitPath(path).name}</b>
              </span>
            </div>
          ))}
        </article>
      )}
      {entries.map((e) =>
        "fix" in e ? <TestFix key={`fix-${e.fix.round}`} fix={e.fix} /> : <Commit key={e.commit.sha} commit={e.commit} fresh={e.first && snap.now - ms(e.commit.at) < 6000} onDiff={onDiff} />,
      )}
      {!entries.length && !snap.drafts.length && <p className="rail-empty">Nothing has changed yet. Each round's fixes show up here as a commit, with every file and its diff.</p>}
    </>
  );
}
