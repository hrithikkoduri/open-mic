// The clock of the watch page. A recorded run replays on a compressed time axis (long waits shrink to a few seconds,
// so a 60-minute run plays in minutes and nothing ever sits still); a live run's clock is just now.
import { useEffect, useMemo, useRef, useState } from "react";
import type { WatchRun } from "@agent-playground/core";

/** No wait in a replay lasts longer than this. */
const MAX_GAP_MS = 3000;
const TICK_MS = 80;
const TAIL_MS = 3000;

export interface Axis {
  real: number[];
  virt: number[];
  end: number;
}

export function buildAxis(times: number[]): Axis {
  const real = [...new Set(times.filter(Number.isFinite))].sort((a, b) => a - b);
  const virt = [0];
  for (let i = 1; i < real.length; i++) virt.push(virt[i - 1] + Math.min(real[i] - real[i - 1], MAX_GAP_MS));
  return { real, virt, end: virt.at(-1) ?? 0 };
}

const between = (xs: number[], ys: number[], x: number): number => {
  if (x <= xs[0]) return ys[0];
  if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
  let lo = 0;
  let hi = xs.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= x) lo = mid;
    else hi = mid;
  }
  const span = xs[hi] - xs[lo];
  return span ? ys[lo] + ((x - xs[lo]) / span) * (ys[hi] - ys[lo]) : ys[lo];
};
export const toReal = (a: Axis, v: number) => between(a.virt, a.real, v);
export const toVirtual = (a: Axis, t: number) => between(a.real, a.virt, t);

const ms = (iso?: string) => (iso ? Date.parse(iso) : Number.NaN);

/** Every moment something happened in the run. */
export function runTimes(run: WatchRun): number[] {
  const out: number[] = [];
  for (const e of run.claude) out.push(ms(e.at));
  for (const c of run.commits) out.push(ms(c.at));
  for (const r of run.rounds) {
    out.push(ms(r.started_at), ms(r.ended_at));
    for (const p of r.pairs) {
      out.push(ms(p.started_at), ms(p.ended_at));
      for (const t of p.turns) out.push(ms(t.at));
    }
  }
  // A little time after the last thing, so its text finishes appearing before the replay stops.
  out.push(Math.max(...out.filter(Number.isFinite)) + TAIL_MS);
  return out;
}

export interface Clock {
  /** The moment being shown, as a real time (ms). */
  now: number;
  recorded: boolean;
  axis: Axis;
  /** Replay position, 0…axis.end. */
  position: number;
  playing: boolean;
  speed: number;
  toggle(): void;
  setSpeed(s: number): void;
  seek(position: number): void;
  seekTime(realMs: number): void;
}

const NO_AXIS: Axis = { real: [0], virt: [0], end: 0 };

/** `offset` is how far the server's clock is ahead of this browser's, so a live run's "now" is the server's. */
export function useClock(run: WatchRun, offset = 0): Clock {
  const axis = useMemo(() => (run.recorded ? buildAxis(runTimes(run)) : NO_AXIS), [run]);
  const firstRound = ms(run.rounds[0]?.started_at);
  // A replay opens just before round 1; `?at=0.4` opens it 40% of the way in, and `&paused` holds it there.
  const query = new URLSearchParams(window.location.search);
  const at = Number.parseFloat(query.get("at") ?? "");
  const start = Number.isFinite(at) ? Math.max(0, Math.min(1, at)) * axis.end : run.recorded && Number.isFinite(firstRound) ? Math.max(0, toVirtual(axis, firstRound) - 1500) : 0;
  const [position, setPosition] = useState(start);
  const [playing, setPlaying] = useState(!query.has("paused"));
  const [speed, setSpeed] = useState(2);
  const [liveNow, setLiveNow] = useState(Date.now());
  const speedRef = useRef(speed);
  speedRef.current = speed;

  useEffect(() => {
    if (!run.recorded) {
      const id = setInterval(() => setLiveNow(Date.now()), 250);
      return () => clearInterval(id);
    }
    if (!playing) return;
    const id = setInterval(() => {
      setPosition((p) => {
        const next = Math.min(axis.end, p + TICK_MS * speedRef.current);
        if (next >= axis.end) setPlaying(false);
        return next;
      });
    }, TICK_MS);
    return () => clearInterval(id);
  }, [run.recorded, playing, axis]);

  return {
    now: run.recorded ? toReal(axis, position) : liveNow + offset,
    recorded: Boolean(run.recorded),
    axis,
    position: run.recorded ? position : axis.end,
    playing: run.recorded ? playing : true,
    speed,
    toggle: () => {
      if (position >= axis.end) setPosition(0);
      setPlaying((p) => !p);
    },
    setSpeed,
    seek: (p) => setPosition(Math.max(0, Math.min(axis.end, p))),
    seekTime: (t) => setPosition(toVirtual(axis, t)),
  };
}
