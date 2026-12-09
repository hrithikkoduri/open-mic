// The replay bar of a recorded run: the whole run as one strip (setup, each round as its tests, the fixing between
// rounds, the pull request), a playhead to drag, and play and speed.
import { useEffect, useMemo, useRef, type CSSProperties } from "react";
import { Pause, Play } from "./face.tsx";
import { toVirtual, type Clock } from "./replay.ts";
import { ms, type Model, type Snapshot } from "./view.ts";

interface Segment {
  key: string;
  label: string;
  kind: "setup" | "round" | "fix" | "wrap";
  from: number;
  to: number;
  round?: number;
}

const SPEEDS = [1, 2, 4, 8];

function segments(model: Model, clock: Clock): Segment[] {
  const v = (iso?: string) => toVirtual(clock.axis, ms(iso));
  const out: Segment[] = [];
  let at = 0;
  model.run.rounds.forEach((r, i) => {
    const from = v(r.started_at);
    const to = v(r.ended_at);
    if (from > at) out.push({ key: `gap${i}`, label: i === 0 ? "Setup" : "Fix", kind: i === 0 ? "setup" : "fix", from: at, to: from });
    out.push({ key: `r${r.n}`, label: r.token_saving ? "Token saving" : `Round ${r.n}`, kind: "round", from, to, round: r.n });
    at = to;
  });
  if (clock.axis.end > at) out.push({ key: "wrap", label: model.run.pr ? "Report and PR" : "Wrap-up", kind: "wrap", from: at, to: clock.axis.end });
  return out;
}

export function Timeline({ clock, model, snap }: { clock: Clock; model: Model; snap: Snapshot }) {
  const segs = useMemo(() => segments(model, clock), [model, clock.axis]);
  const track = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const seekAt = (x: number) => {
    const el = track.current;
    if (!el) return;
    for (const [i, child] of [...el.children].entries()) {
      const box = child.getBoundingClientRect();
      if (x <= box.right || i === el.children.length - 1) {
        const f = Math.max(0, Math.min(1, (x - box.left) / box.width));
        clock.seek(segs[i].from + f * (segs[i].to - segs[i].from));
        return;
      }
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, button, a")) return;
      if (e.key === " ") {
        e.preventDefault();
        clock.toggle();
      } else if (e.key === "ArrowRight") clock.seek(clock.position + 15000);
      else if (e.key === "ArrowLeft") clock.seek(clock.position - 15000);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <footer className="timeline">
      <button type="button" className="play" onClick={clock.toggle} aria-label={clock.playing ? "Pause" : "Play"}>
        {clock.playing ? <Pause /> : <Play />}
      </button>
      <div className="tl-when">
        <b>Recorded run</b>
        <span>{new Date(snap.now).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>
      </div>
      <div
        className="track"
        ref={track}
        onPointerDown={(e) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          seekAt(e.clientX);
        }}
        onPointerMove={(e) => dragging.current && seekAt(e.clientX)}
        onPointerUp={() => (dragging.current = false)}
      >
        {segs.map((s) => {
          const f = Math.max(0, Math.min(1, (clock.position - s.from) / (s.to - s.from || 1)));
          const round = s.round !== undefined ? snap.rounds.find((r) => r.n === s.round) : undefined;
          const pairs = s.round !== undefined ? model.run.rounds.find((r) => r.n === s.round)?.pairs : undefined;
          return (
            <div key={s.key} className="tl-seg" data-kind={s.kind} data-state={f >= 1 ? "past" : f > 0 ? "now" : "next"} style={{ flexGrow: s.to - s.from, "--f": `${f * 100}%` } as CSSProperties}>
              <div className="tl-bar">
                {pairs?.map((p, i) => (
                  <i key={i} data-status={round?.pairs[i]?.status ?? "queued"} style={{ flexGrow: Math.max(1, ms(p.ended_at) - ms(p.started_at)) }} />
                ))}
                {clock.position >= s.from && (clock.position < s.to || s === segs.at(-1)) && <span className="playhead" style={{ left: `${f * 100}%` }} />}
              </div>
              <span className="tl-label">{s.label}</span>
            </div>
          );
        })}
      </div>
      <div className="seg speeds" role="group" aria-label="Speed">
        {SPEEDS.map((s) => (
          <button key={s} type="button" aria-pressed={clock.speed === s} onClick={() => clock.setSpeed(s)}>
            {s}×
          </button>
        ))}
      </div>
    </footer>
  );
}
