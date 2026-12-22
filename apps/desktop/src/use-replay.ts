// The sample run's clock: a recorded run played back, with the long waits squeezed (the watch page's own axis).
import { useEffect, useMemo, useRef, useState } from "react";
import type { WatchRun } from "@open-mic/core";
import { buildAxis, runTimes, toReal } from "@watch/replay.ts";

const TICK_MS = 60;

export interface Replay {
  /** The moment being shown, as a real time (ms). */
  now: number;
  /** 0 to 1 through the run. */
  at: number;
  playing: boolean;
  toggle(): void;
  seek(at: number): void;
}

export function useReplay(run: WatchRun, startAt: number, holds = false): Replay {
  const axis = useMemo(() => buildAxis(runTimes(run)), [run]);
  const [position, setPosition] = useState(startAt * axis.end);
  const [playing, setPlaying] = useState(startAt < 1 && !holds);
  const speed = useRef(2);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      setPosition((p) => {
        const next = Math.min(axis.end, p + TICK_MS * speed.current);
        if (next >= axis.end) setPlaying(false);
        return next;
      });
    }, TICK_MS);
    return () => clearInterval(id);
  }, [playing, axis]);
  return {
    now: toReal(axis, position),
    at: axis.end ? position / axis.end : 0,
    playing,
    toggle: () => {
      if (position >= axis.end) setPosition(0);
      setPlaying((p) => !p);
    },
    seek: (at) => setPosition(Math.max(0, Math.min(1, at)) * axis.end),
  };
}
