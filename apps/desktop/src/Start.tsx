// Where every audit begins: a GitHub link, one of the user's own repos, or a folder on this Mac.
import { useEffect, useState } from "react";
import { AgentFace } from "@watch/face.tsx";
import { Folder } from "./icons.tsx";
import { AgentLogo, GithubLogo } from "./logos.tsx";
import { Repos } from "./Repos.tsx";
import { useSlow } from "./use-slow.ts";
import type { Driver } from "./sessions.ts";

export interface StartProps {
  driver: Driver;
  link?: string;
  onDriver(d: Driver): void;
  onLink(link: string): Promise<string | undefined>;
  onFolder(): Promise<string | undefined>;
}

export function Start({ driver, link = "", onDriver, onLink, onFolder }: StartProps) {
  const [text, setText] = useState(link);
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState<"link" | "folder">();
  const slow = useSlow(busy === "link");
  const [repos, setRepos] = useState(false);
  const go = async (from: "link" | "folder", add: () => Promise<string | undefined>) => {
    setBusy(from);
    setProblem(undefined);
    setProblem(await add());
    setBusy(undefined);
  };
  if (repos) return <Repos onPick={onLink} onBack={() => setRepos(false)} />;
  return (
    <div className="start">
      <div className="start-faces" aria-hidden="true">
        {["Dexter", "Triage Agent", "Deep Researcher"].map((name, i) => (
          <AgentFace key={name} name={name} size={i === 1 ? 76 : 58} awake />
        ))}
      </div>
      <h1>Which agent do you want to check?</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) return;
          if (!text.trim()) return setProblem("Paste the link to your agent's repo.");
          void go("link", () => onLink(text.trim()));
        }}
      >
        <input
          autoFocus
          value={text}
          placeholder="Paste a GitHub link"
          aria-label="GitHub link"
          spellCheck={false}
          onChange={(e) => {
            setText(e.target.value);
            setProblem(undefined);
          }}
        />
        <button className="btn primary" disabled={Boolean(busy)}>
          {busy === "link" && <i className="spin" />}
          {busy === "link" ? "Getting the code" : "Check it"}
        </button>
      </form>
      {slow && (
        <p className="start-slow" role="status">
          Still downloading. A big repo can take a minute.
        </p>
      )}
      {problem && <p className="start-problem">{problem}</p>}
      <div className="start-or">or</div>
      <div className="start-ways">
        <button className="btn start-folder" disabled={Boolean(busy)} onClick={() => setRepos(true)}>
          <GithubLogo /> Pick from your GitHub
        </button>
        <button className="btn start-folder" disabled={Boolean(busy)} onClick={() => void go("folder", onFolder)}>
          <Folder /> Choose a folder on this Mac
        </button>
      </div>
      <div className="start-with">
        Uses your
        <div className="segmented small" role="radiogroup" aria-label="Uses your">
          {(["claude", "codex"] as const).map((d) => (
            <button key={d} type="button" role="radio" aria-checked={driver === d} onClick={() => onDriver(d)}>
              <AgentLogo driver={d} size={12} /> {d === "claude" ? "Claude Code" : "Codex"}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function StartSheet({ onClose, ...start }: StartProps & { onClose(): void }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className="sheet-back" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="New">
        <Start {...start} />
      </div>
    </div>
  );
}
