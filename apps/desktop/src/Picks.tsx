// What to test: one list, whatever kind of agent it is. Each line is a problem found in its code; the last one, when it
// wastes money, is its cost. Everything ticked goes into one test, with one plan and one pull request.
import { useEffect, useRef, useState } from "react";
import type { AuditRecord, Finding, Picked } from "@open-mic/audit";
import { SessionLink } from "./Findings.tsx";
import { Arrow, Check } from "./icons.tsx";
import type { Session } from "./sessions.ts";

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const listed = (all: string[]) => (all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all.at(-1)}` : all[0]);

/** What is ticked: everything not tested yet, to begin with. A new finding is ticked as it joins. */
export function usePicks(audit: AuditRecord) {
  const wastes = audit.wastes.length > 0;
  const [findings, setFindings] = useState(() => new Set(audit.findings.filter((f) => !f.sessions.length).map((f) => f.id)));
  const [cheaper, setCheaper] = useState(wastes);
  const known = useRef(new Set(audit.findings.map((f) => f.id)));
  useEffect(() => {
    const fresh = audit.findings.filter((f) => !known.current.has(f.id)).map((f) => f.id);
    fresh.forEach((id) => known.current.add(id));
    if (fresh.length) setFindings((s) => new Set([...s, ...fresh]));
  }, [audit.findings]);
  return {
    findings,
    cheaper,
    all: findings.size === audit.findings.length && cheaper === wastes,
    count: findings.size + Number(cheaper),
    picked: { findings: [...findings].sort((a, b) => a - b), cheaper } satisfies Picked,
    pick: (id: number, on: boolean) => setFindings((s) => new Set(on ? [...s, id] : [...s].filter((x) => x !== id))),
    setCheaper,
    pickAll: (on: boolean) => {
      setFindings(new Set(on ? audit.findings.map((f) => f.id) : []));
      setCheaper(on && wastes);
    },
  };
}
export type Picks = ReturnType<typeof usePicks>;

/** One thing to test: the rule, what was found in the code, and what we would try. */
function Row({ on, onChange, rule, found, tried, asked }: { on: boolean; onChange(on: boolean): void; rule: string; found: string; tried?: string; asked?: string }) {
  return (
    <label className={`pick${on ? " on" : ""}`}>
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} aria-label={rule} />
      <i className="box" aria-hidden="true">
        {on && <Check size={12} />}
      </i>
      <span className="pick-words">
        <b>{rule}</b>
        <dl>
          {asked && (
            <>
              <dt>You asked</dt>
              <dd>{asked}</dd>
            </>
          )}
          <dt>We found</dt>
          <dd>{found}</dd>
          {tried && (
            <>
              <dt>We'd try</dt>
              <dd className="tried">{tried}</dd>
            </>
          )}
        </dl>
      </span>
    </label>
  );
}

export function PickList({ audit, sessions, added, picks, onOpen }: { audit: AuditRecord; sessions: Session[]; added?: number; picks: Picks; onOpen(s: Session): void }) {
  const tested = (f: Finding) => f.sessions.map((name) => sessions.find((s) => s.playground === name)).findLast(Boolean);
  return (
    <ul className="picks">
      {audit.findings.map((f) => {
        const session = tested(f);
        return (
          <li key={f.id} className={f.id === added ? "just-added" : undefined}>
            <Row on={picks.findings.has(f.id)} onChange={(on) => picks.pick(f.id, on)} rule={f.rule.replace(/\.$/, "")} found={f.risk} tried={f.scenario} asked={f.question} />
            {session && <SessionLink session={session} onOpen={onOpen} />}
          </li>
        );
      })}
      {audit.wastes.length > 0 && (
        <li>
          <Row
            on={picks.cheaper}
            onChange={picks.setCheaper}
            rule="It doesn't cost more than it has to"
            found={`It pays again and again for ${listed(audit.wastes.map((w) => lower(w.what)))}.`}
            tried="The same tests once more after a cheaper version, to compare what a conversation costs."
          />
        </li>
      )}
    </ul>
  );
}

/** Stays at the foot of the page: how much is ticked, and the one button. */
export function PickBar({ picks, onTest }: { picks: Picks; onTest(p: Picked): void }) {
  const { count } = picks;
  return (
    <div className="pick-bar">
      <span>
        <b>{count ? `${count} picked` : "Nothing picked"}</b>
        {count ? "You see the plan before anything runs." : "Tick what you want to test."}
      </span>
      <button className="btn primary" disabled={!count} onClick={() => onTest(picks.picked)}>
        {count > 1 ? `Test these ${count}` : "Test this"} <Arrow size={14} />
      </button>
    </div>
  );
}
