// A commit's changes, file by file: the list on the left, the picked file's diff on the right.
import { useEffect, useMemo } from "react";
import type { WatchCommit } from "@agent-playground/core";
import { Cross } from "../face.tsx";
import { commitBody, commitTitle, isPlaygroundFile } from "../view.ts";
import { FileRow } from "./Changes.tsx";

interface Line {
  kind: "hunk" | "add" | "del" | "ctx";
  old?: number;
  new?: number;
  text: string;
}

export function diffLines(patch: string): Line[] {
  const out: Line[] = [];
  let o = 0;
  let n = 0;
  const rows = patch.replace(/\n$/, "").split("\n");
  for (const row of rows) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?(.*)$/.exec(row);
    if (hunk) {
      o = Number(hunk[1]);
      n = Number(hunk[2]);
      out.push({ kind: "hunk", text: hunk[3] });
    } else if (row.startsWith("+")) out.push({ kind: "add", new: n++, text: row.slice(1) });
    else if (row.startsWith("-")) out.push({ kind: "del", old: o++, text: row.slice(1) });
    else if (!row.startsWith("\\")) out.push({ kind: "ctx", old: o++, new: n++, text: row.slice(1) });
  }
  return out;
}

export function DiffDrawer({ commit, path, onPath, onClose }: { commit: WatchCommit; path?: string; onPath(path: string): void; onClose(): void }) {
  const files = useMemo(() => [...commit.files].sort((a, b) => Number(isPlaygroundFile(a.path)) - Number(isPlaygroundFile(b.path))), [commit]);
  const file = files.find((f) => f.path === path) ?? files[0];
  const lines = useMemo(() => (file ? diffLines(file.patch) : []), [file]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="scrim" onClick={onClose}>
      <aside className="drawer" role="dialog" aria-label={commitTitle(commit)} onClick={(e) => e.stopPropagation()}>
        <header className="drawer-head">
          <div>
            <b>{commitTitle(commit)}</b>
            <code>{commit.sha}</code>
            {commitBody(commit) && <p>{commitBody(commit)}</p>}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <Cross />
          </button>
        </header>
        <div className="drawer-body">
          <nav className="drawer-files">
            {files.map((f) => (
              <FileRow key={f.path} file={f} active={f === file} onClick={() => onPath(f.path)} />
            ))}
          </nav>
          <div className="diff">
            {file && <div className="diff-path">{file.path}</div>}
            {lines.map((l, i) =>
              l.kind === "hunk" ? (
                <div key={i} className="diff-hunk">
                  {l.text || "⋯"}
                </div>
              ) : (
                <div key={i} className="diff-line" data-kind={l.kind}>
                  <span>{l.old ?? ""}</span>
                  <span>{l.new ?? ""}</span>
                  <code>{l.text || " "}</code>
                </div>
              ),
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
