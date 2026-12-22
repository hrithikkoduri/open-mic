// The watch page, inside the studio: the same live page anyone with the link sees, opened over the window and closed
// again with Back. The link can be copied or opened in a browser from here.
import { useEffect, useState } from "react";
import { Back, Check, Copy, Out } from "./icons.tsx";

export function WatchView({ url, shown, onBack }: { url: string; shown: string; onBack(): void }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onBack();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onBack]);
  const copy = () => {
    void navigator.clipboard?.writeText(shown);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  return (
    <div className="watch">
      <header className="watch-bar" data-tauri-drag-region>
        <button className="btn" onClick={onBack}>
          <Back /> Back to the studio
        </button>
        <div className="watch-link">
          <span className="live-dot" />
          <b>Watch page</b>
          <code>{shown}</code>
        </div>
        <div className="watch-actions">
          <button className="btn" onClick={copy}>
            {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy link"}
          </button>
          <a className="btn" href={url} target="_blank" rel="noreferrer">
            Open in browser <Out size={13} />
          </a>
        </div>
      </header>
      <p className="watch-note">Anyone with this link can watch every conversation. It holds a secret token: share it only with people who should see this playground.</p>
      <iframe title="Watch page" src={url} />
    </div>
  );
}
