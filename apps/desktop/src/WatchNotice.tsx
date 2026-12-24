// The watch page is there: said once, where the eye is, while the agent gets ready. Later it is the button in the bar.
import { Copy, Check, Screen } from "./icons.tsx";
import { useCopied } from "./use-copied.ts";

export function WatchNotice({ link, onWatch }: { link: string; onWatch(): void }) {
  const [copied, copy] = useCopied(link);
  return (
    <section className="watch-ready">
      <Screen />
      <p>
        <b>The watch page is ready.</b> <span>{copied ? "Anyone with this link can watch every conversation." : "Follow it live, or send someone the link."}</span>
      </p>
      <button className="btn" onClick={copy}>
        {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy link"}
      </button>
      <button className="btn primary" onClick={onWatch}>
        Watch
      </button>
    </section>
  );
}
