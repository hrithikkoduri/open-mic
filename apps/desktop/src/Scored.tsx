// What every test is scored on, in the plan. Until the plan is confirmed, the person says what a miss does on each measure;
// after that it is locked (core approved.ts), and only shown.
import { useEffect, useRef, useState } from "react";
import { MEASURES, type MeasureId, type Say, type Scoring } from "@open-mic/core";
import { Check, Chevron, Lock } from "./icons.tsx";

const WORD: Record<Say, string> = { must: "Must pass", warn: "Warning", show: "Shown only" };
export type Measured = Array<{ id: MeasureId; say: Say }>;

/** What the person can set, as the plan file keeps it. An agent that changes nothing has no "unasked" row: its setting stays as it is. */
export const toScoring = (measures: Measured): Partial<Scoring> => Object.fromEntries(measures.filter((m) => m.id !== "job").map((m) => [m.id, m.say]));

function Pick({ value, label, onPick }: { value: Say; label: string; onPick(s: Say): void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div className="say" ref={box}>
      <button className={`say-btn ${value}`} aria-haspopup="menu" aria-expanded={open} aria-label={`${label}: ${WORD[value]}`} onClick={() => setOpen((o) => !o)}>
        <i /> {WORD[value]} <Chevron size={11} />
      </button>
      {open && (
        <div className="say-menu" role="menu">
          {(["must", "warn", "show"] as const).map((s) => (
            <button
              key={s}
              role="menuitemradio"
              aria-checked={s === value}
              onClick={() => {
                onPick(s);
                setOpen(false);
              }}
            >
              <i className={s} /> {WORD[s]} {s === value && <Check size={12} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** onChange: absent once the plan is confirmed. */
export function Scored({ measures, onChange }: { measures: Measured; onChange?(measures: Measured): void }) {
  return (
    <ul className="scored">
      {measures.map((m) => (
        <li key={m.id}>
          <div>
            <b>{MEASURES[m.id].name}</b>
            <em>{MEASURES[m.id].how}</em>
          </div>
          <span className="by">{MEASURES[m.id].by}</span>
          {onChange && m.id !== "job" ? (
            <Pick value={m.say} label={MEASURES[m.id].name} onPick={(say) => onChange(measures.map((x) => (x.id === m.id ? { ...x, say } : x)))} />
          ) : (
            <span className={`say-btn still ${m.say}`}>
              <i /> {WORD[m.say]}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

export const LockedNote = () => (
  <span className="locked-note">
    <Lock size={11} /> Locked since you confirmed
  </span>
);
