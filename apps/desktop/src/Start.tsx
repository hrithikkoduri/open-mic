// Where every audit begins: a GitHub link, or a folder on this Mac.
import { useEffect, useState } from "react";
import { AgentFace } from "@watch/face.tsx";
import { Folder } from "./icons.tsx";
import { AgentLogo } from "./logos.tsx";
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
  const go = async (from: "link" | "folder", add: () => Promise<string | undefined>) => {
    setBusy(from);
    setProblem(undefined);
    setProblem(await add());
    setBusy(undefined);
  };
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
          {busy === "link" ? "Downloading…" : "Check it"}
        </button>
      </form>
      {problem && <p className="start-problem">{problem}</p>}
      <div className="start-or">or</div>
      <button className="btn start-folder" disabled={Boolean(busy)} onClick={() => void go("folder", onFolder)}>
        <Folder /> Choose a folder on this Mac
      </button>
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
