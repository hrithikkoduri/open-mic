// Claude Code's session, as a terminal would show it: what it says, each command and edit, the status it reports,
// and the commits it makes. It stays at the newest line.
import { memo, useState } from "react";
import type { ClaudeEvent, WatchCommit } from "@agent-playground/core";
import { Check } from "../face.tsx";
import { Markdown } from "../md.tsx";
import { useStick } from "../use-stick.ts";
import { clock, commitTotals, ms, reveal, type Model, type Snapshot } from "../view.ts";
import { Pane } from "./Pane.tsx";

const WHERE = { laptop: "on your laptop", playground: "on the playground computer" } as const;
/** Checking on a round is worth one quiet line, not a row of its own weight. */
const QUIET = new Set(["round_status", "check_key", "check_plan"]);

function MiniDiff({ diff }: { diff: string }) {
  const [open, setOpen] = useState(false);
  const lines = diff.split("\n");
  const shown = open ? lines : lines.slice(0, 7);
  return (
    <div className="minidiff">
      {shown.map((l, i) => (
        <div key={i} data-sign={l[0] === "+" ? "add" : l[0] === "-" ? "del" : undefined}>
          {l || " "}
        </div>
      ))}
      {lines.length > 7 && (
        <button type="button" className="linkish" onClick={() => setOpen(!open)}>
          {open ? "Show less" : `Show ${lines.length - 7} more lines`}
        </button>
      )}
    </div>
  );
}

interface RowProps {
  e: ClaudeEvent;
  /** A `say` still being written shows only this much. */
  text?: string;
  /** A pair named by ids, in words: "Morgan Lee · Asks about cancelling". */
  detail?: string;
  commit?: WatchCommit;
  onDiff(sha: string): void;
}

const Row = memo(function Row({ e, text, detail, commit, onDiff }: RowProps) {
  if (e.kind === "moved") return <div className="ev moved">Claude Code moved to the playground computer on Runta</div>;
  if (e.kind === "status")
    return (
      <div className="ev status">
        <span>{e.now}</span>
        <time>{clock(ms(e.at))}</time>
      </div>
    );
  if (e.kind === "user")
    return (
      <div className="ev you">
        <b>You</b>
        <span>{e.text}</span>
      </div>
    );
  if (e.kind === "say")
    return (
      <div className="ev say">
        <i className="bullet" />
        <Markdown text={text ?? e.text} />
      </div>
    );
  if (QUIET.has(e.tool))
    return (
      <div className="ev quiet">
        <i className="bullet" />
        {e.title}
      </div>
    );
  const totals = commit && commitTotals(commit);
  return (
    <div className="ev tool" data-tool={e.tool === "Bash" ? "bash" : e.tool === "Edit" || e.tool === "Write" ? "edit" : e.tool === "Ask" ? "ask" : "own"}>
      <i className="bullet" />
      <div>
        <div className="tool-title">
          {e.title}
          {e.added !== undefined && (
            <span className="delta">
              <b className="add">+{e.added}</b>
              {e.removed ? <b className="del">−{e.removed}</b> : null}
            </span>
          )}
        </div>
        {e.tool === "Bash" && e.detail && <pre className="cmd">{e.detail}</pre>}
        {e.tool !== "Bash" && (detail ?? e.detail) && <div className="tool-detail">{detail ?? e.detail}</div>}
        {e.diff && <MiniDiff diff={e.diff} />}
        {commit && totals && (
          <button type="button" className="commit-chip" onClick={() => onDiff(commit.sha)}>
            <code>{commit.sha}</code>
            {commit.files.length} files changed <b className="add">+{totals.added}</b> <b className="del">−{totals.removed}</b>
            <span>View changes</span>
          </button>
        )}
      </div>
    </div>
  );
});

export function ClaudePane({ snap, model, onDiff }: { snap: Snapshot; model: Model; onDiff(sha: string): void }) {
  const working = snap.phase.key !== "done";
  const last = snap.events.at(-1);
  const stick = useStick<HTMLDivElement>(`${snap.events.length}:${last?.kind === "say" ? reveal(last.text, ms(last.at), snap.now).length : 0}`);
  const pairWords = (detail?: string) => {
    const m = detail && /^(\S+) · (\S+)$/.exec(detail);
    return m ? `${model.person(m[1], m[2]).name} (${model.person(m[1], m[2]).behaviour.toLowerCase()}) · ${model.title(m[1])}` : undefined;
  };
  const commitFor = (e: ClaudeEvent) => {
    const n = e.kind === "tool" && e.tool === "commit_round" ? /round (\d+)/.exec(e.title)?.[1] : undefined;
    return n ? snap.commits.find((c) => c.round === Number(n)) : undefined;
  };

  return (
    <Pane area="claude" icon={<span className="claude-mark">✻</span>} title="Claude Code" meta={WHERE[snap.where]}>
      {snap.status && (
        <div className="now" data-working={working || undefined}>
          <span className="now-k">{working ? <i className="spinner" /> : <Check />}</span>
          <div>
            <div className="now-what">{snap.status.now}</div>
            {snap.status.why && <div className="now-why">{snap.status.why}</div>}
          </div>
        </div>
      )}
      <div className="stream" ref={stick.ref} onScroll={stick.onScroll}>
        {snap.events.map((e, i) => (
          <Row
            key={i}
            e={e}
            text={e.kind === "say" && e === last ? reveal(e.text, ms(e.at), snap.now) : undefined}
            detail={e.kind === "tool" ? pairWords(e.detail) : undefined}
            commit={commitFor(e)}
            onDiff={onDiff}
          />
        ))}
        {working && <div className="cursor" />}
      </div>
    </Pane>
  );
}
