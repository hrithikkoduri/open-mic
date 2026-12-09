// A live run: the page asks the progress server for the whole run every couple of seconds. The server answers "not
// modified" while nothing has changed, so an idle page costs almost nothing.
import { useEffect, useState } from "react";
import type { WatchRun } from "@agent-playground/core";
import { App } from "./App.tsx";

const POLL_MS = 2000;
/** The link's secret token: the page sends it with its own requests, so it works even where the cookie is blocked. */
const token = new URLSearchParams(window.location.search).get("t");

interface Live {
  run?: WatchRun;
  /** How far the server's clock is ahead of this browser's (ms). */
  offset: number;
  problem?: string;
}

function useLiveRun(): Live {
  const [live, setLive] = useState<Live>({ offset: 0 });
  useEffect(() => {
    let etag = "";
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const ask = async () => {
      try {
        const res = await fetch(`api/watch${token ? `?t=${encodeURIComponent(token)}` : ""}`, { cache: "no-store", headers: etag ? { "if-none-match": etag } : {} });
        const serverNow = Date.parse(res.headers.get("date") ?? "");
        // The server's Date is to the second: keep the offset we have unless the clocks really moved apart.
        const offset = (was: number) => (Number.isFinite(serverNow) && Math.abs(serverNow - Date.now() - was) > 3000 ? serverNow - Date.now() : was);
        if (res.status === 304) setLive((l) => ({ ...l, offset: offset(l.offset), problem: undefined }));
        else if (res.ok) {
          const run = (await res.json()) as WatchRun;
          etag = res.headers.get("etag") ?? "";
          setLive((l) => ({ run, offset: offset(l.offset) }));
        } else
          setLive((l) => ({
            ...l,
            problem: res.status === 401 ? "This link's token isn't valid. Run `apl link` to get the link again." : `The playground computer answered with an error (${res.status}). Trying again.`,
          }));
      } catch {
        setLive((l) => ({ ...l, problem: "Can't reach the playground computer. Trying again." }));
      }
      if (!stopped) timer = setTimeout(ask, POLL_MS);
    };
    void ask();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);
  return live;
}

export function Live() {
  const live = useLiveRun();
  if (!live.run) return <div className="boot">{live.problem ?? "Connecting to the playground computer"}</div>;
  return (
    <>
      <App run={live.run} offset={live.offset} />
      {live.problem && (
        <div className="notice" role="status">
          {live.problem}
        </div>
      )}
    </>
  );
}
