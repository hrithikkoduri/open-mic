// The user clicked "Open in Open Mic" on an audit at open-mic.dev. Any page could have sent that link, so what it will do is
// said first: whose code comes to this Mac, and where to.
import { useEffect, useState } from "react";
import { AgentFace } from "@watch/face.tsx";
import { Folder } from "./icons.tsx";
import { GithubLogo } from "./logos.tsx";
import { useSlow } from "./use-slow.ts";

export function Arrival({
  repo,
  leaves,
  onOpen,
  onFolder,
  onClose,
}: {
  repo: string;
  /** A session is open: this closes it. */ leaves: boolean;
  onOpen(): Promise<string | undefined>;
  onFolder(): Promise<string | undefined>;
  onClose(): void;
}) {
  const [busy, setBusy] = useState<"open" | "folder">();
  const [problem, setProblem] = useState<string>();
  const name = repo.split("/")[1];
  const slow = useSlow(busy === "open");
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [busy, onClose]);
  const go = async (which: "open" | "folder", run: () => Promise<string | undefined>) => {
    setBusy(which);
    setProblem(undefined);
    const why = await run();
    setProblem(why);
    setBusy(undefined);
  };
  return (
    <div className="sheet-back">
      <div className="sheet arrival" role="dialog" aria-modal="true" aria-label="Open your audit">
        <AgentFace size={76} name={name} awake />
        <h1>Open your audit from open-mic.dev?</h1>
        <p className="arrival-repo">
          <GithubLogo size={14} /> {repo}
        </p>
        <p>
          Open Mic gets its code from GitHub into <b>Open Mic/{name}</b> in your home folder, and starts from what the website found.
        </p>
        {leaves && <p>The session you have open closes. On Runta, it keeps going.</p>}
        {problem && <p className="start-problem">{problem}</p>}
        <button className="btn primary" autoFocus disabled={Boolean(busy)} onClick={() => void go("open", onOpen)}>
          {busy === "open" && <i className="spin" />}
          {busy === "open" ? "Getting the code" : "Open it"}
        </button>
        {slow && <p role="status">Still downloading. A big repo can take a minute.</p>}
        <button className="btn ghost" disabled={Boolean(busy)} onClick={() => void go("folder", onFolder)}>
          <Folder /> I have the code on this Mac
        </button>
        <button className="arrival-not" disabled={Boolean(busy)} onClick={onClose}>
          Not now
        </button>
      </div>
    </div>
  );
}
