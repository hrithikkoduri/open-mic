// The order things appear in on a live page. The page learns of a conversation in batches (it asks every two seconds),
// so three tool calls and a reply can all land at once. The playhead acts them out one after another, in the order they
// happened: each step appears, then the reply writes itself in, then the next thing. Nothing shows before what led to it.
import { useCallback, useEffect, useState } from "react";

/** How long a step (a tool call, a handover) has the floor before the next thing appears. */
const STEP_MS = 280;
/** Further behind than this (the tab was in the background), the page stops acting it out and shows where things stand. */
const BEHIND = 8;
const KEEP = 3;

interface Head {
  key: string;
  shown: number;
  /** Whether the newest thing shown has finished appearing. */
  settled: boolean;
}

/**
 * `texts[i]` says whether item i is something said (it settles when it has finished writing itself: call `settle`);
 * anything else settles after a moment. A conversation that comes into view shows everything it already has.
 */
export function usePlayhead(key: string, texts: boolean[], on: boolean) {
  const total = texts.length;
  const [head, setHead] = useState<Head>({ key, shown: total, settled: true });
  let h = head;
  if (h.key !== key) {
    h = { key, shown: total, settled: true };
    setHead(h);
  }
  const settle = useCallback(() => setHead((p) => (p.settled ? p : { ...p, settled: true })), []);
  // The next thing appears once the one before it has settled.
  useEffect(() => {
    if (!on || !h.settled || h.shown >= total) return;
    setHead((p) => (p.key !== key || !p.settled || p.shown >= total ? p : { key, shown: total - p.shown > BEHIND ? total - KEEP : p.shown + 1, settled: false }));
  }, [on, key, total, h.settled, h.shown]);
  const timed = !h.settled && !texts[h.shown - 1];
  useEffect(() => {
    if (!on || !timed) return;
    const id = setTimeout(settle, STEP_MS);
    return () => clearTimeout(id);
  }, [on, timed, h.shown, settle]);
  if (!on) return { shown: total, settled: true, settle };
  return { shown: Math.min(h.shown, total), settled: h.settled, settle };
}
