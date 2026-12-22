// What the agent changed in your agent's code, one commit a round, each file's diff a click away.
import { useState } from "react";
import type { WatchCommit, WatchFile } from "@open-mic/core";
import { commitBody, commitTitle, commitTotals, isPlaygroundFile } from "@watch/view.ts";
import { Branch, Chevron } from "./icons.tsx";

function Diff({ file }: { file: WatchFile }) {
  const lines = file.patch.split("\n").filter((l) => !/^(diff --git|index |--- |\+\+\+ )/.test(l));
  return (
    <pre className="diff">
      {lines.map((l, i) => (
        <span key={i} className={l.startsWith("@@") ? "hunk" : l.startsWith("+") ? "add" : l.startsWith("-") ? "rem" : ""}>
          {l || " "}
          {"\n"}
        </span>
      ))}
    </pre>
  );
}

function Commit({ c }: { c: WatchCommit }) {
  const [open, setOpen] = useState<string | undefined>();
  const totals = commitTotals(c);
  const files = c.files.filter((f) => !isPlaygroundFile(f.path));
  return (
    <li className="commit">
      <header>
        <b>{commitTitle(c)}</b>
        <code>{c.sha.slice(0, 7)}</code>
        <span className="delta">
          <b className="add">+{totals.added}</b>
          <b className="rem">−{totals.removed}</b>
        </span>
      </header>
      <p>{commitBody(c)}</p>
      <ul className="files">
        {files.map((f) => (
          <li key={f.path} className={open === f.path ? "open" : ""}>
            <button onClick={() => setOpen(open === f.path ? undefined : f.path)}>
              <span className={`caret${open === f.path ? " open" : ""}`}>
                <Chevron size={12} />
              </span>
              <code>{f.path}</code>
              <span className="delta">
                {f.added ? <b className="add">+{f.added}</b> : null}
                {f.removed ? <b className="rem">−{f.removed}</b> : null}
              </span>
            </button>
            {open === f.path && <Diff file={f} />}
          </li>
        ))}
      </ul>
    </li>
  );
}

export function ChangesTab({ commits, branch, drafts }: { commits: WatchCommit[]; branch: string; drafts: string[] }) {
  return (
    <div className="changes reading">
      <div className="branch">
        <Branch /> <code>{branch}</code>
        <span>Your own branch is never touched. The fixes land here, then in a pull request.</span>
      </div>
      {drafts.length > 0 && (
        <div className="drafts">
          <div className="eyebrow">Being edited now</div>
          {drafts.map((d) => (
            <code key={d}>{d}</code>
          ))}
        </div>
      )}
      {commits.length ? (
        <ul className="commits">
          {[...commits].reverse().map((c) => (
            <Commit key={c.sha} c={c} />
          ))}
        </ul>
      ) : (
        <div className="empty-note">
          <b>No changes yet</b>
          <span>After each round, what was fixed in your agent's code shows here, file by file.</span>
        </div>
      )}
    </div>
  );
}
