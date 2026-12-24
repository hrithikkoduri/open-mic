// The watch page, inside the studio: the same live page anyone with the link sees, opened over the window and closed
// again with Back. It leaves its name off here (?in=app): this bar has it.
import { useEffect } from "react";
import { Back, Check, Copy, Out } from "./icons.tsx";
import { useCopied } from "./use-copied.ts";

const inside = (url: string) => `${url}${url.includes("?") ? "&" : "?"}in=app`;

/** url: the page to show. link: what Copy copies and the browser opens (the real link, with its token). */
export function WatchView({ url, link, title, onBack, onOpen }: { url: string; link: string; title: string; onBack(): void; onOpen(url: string): void }) {
  const [copied, copy] = useCopied(link);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onBack();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onBack]);
  return (
    <div className="watch">
      <header className="watch-bar" data-tauri-drag-region>
        <button className="crumb" onClick={onBack}>
          <Back size={14} />
          {title}
        </button>
        <span className="crumb-sep">/</span>
        <span className="crumb here">Watch page</span>
        <div className="watch-actions">
          {copied && <span>Anyone with this link can watch every conversation.</span>}
          <button className="btn" onClick={copy}>
            {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy link"}
          </button>
          <button className="btn" onClick={() => onOpen(link)}>
            Open in browser <Out size={13} />
          </button>
        </div>
      </header>
      <iframe title="Watch page" src={inside(url)} />
    </div>
  );
}
