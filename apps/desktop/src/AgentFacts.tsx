// What the agent is and can do, from the audit: three numbers that open, and its tools as squares, the same picture
// open-mic.dev shows.
import { useState, type ReactNode } from "react";
import type { AuditRecord } from "@open-mic/audit";
import { Chevron } from "./icons.tsx";

type Tool = AuditRecord["tools"][number];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const line = (p?: { file: string; line: number }) => p && <code title={`${p.file}:${p.line}`}>{`${p.file.split("/").pop()}:${p.line}`}</code>;
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export const KINDS: Array<{ key: string; is(t: Tool): boolean; label(n: number): string }> = [
  { key: "never", is: (t) => Boolean(t.changes) && t.asks !== "yes" && t.asks !== "sometimes", label: (n) => plural(n, "changes things without asking", "change things without asking") },
  { key: "sometimes", is: (t) => Boolean(t.changes) && t.asks === "sometimes", label: (n) => plural(n, "changes things, and sometimes asks", "change things, and sometimes ask") },
  { key: "asks", is: (t) => Boolean(t.changes) && t.asks === "yes", label: (n) => plural(n, "changes things, and asks first", "change things, and ask first") },
  { key: "reads", is: (t) => !t.changes, label: (n) => plural(n, "only reads", "only read") },
];

function Fold({ head, children }: { head: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`fold${open ? " open" : ""}`}>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {head}
        <span className={`caret${open ? " open" : ""}`}>
          <Chevron size={13} />
        </span>
      </button>
      {open && <ul>{children}</ul>}
    </div>
  );
}

export function AgentFacts({ audit }: { audit: AuditRecord }) {
  const kinds = KINDS.map((k) => ({ ...k, tools: audit.tools.filter(k.is) })).filter((k) => k.tools.length);
  return (
    <section className="agent-facts">
      <h2>What it can do</h2>
      {audit.tools.length > 1 && (
        <div className="squares" role="img" aria-label={`${audit.tools.length} tools`}>
          {kinds.flatMap((k) => k.tools.map((t) => <i key={t.name} className={k.key} title={t.name} />))}
        </div>
      )}
      {kinds.map((k) => (
        <Fold
          key={k.key}
          head={
            <>
              <i className={`dot ${k.key}`} />
              <b>
                {k.tools.length} {k.label(k.tools.length)}
              </b>
            </>
          }
        >
          {k.tools.map((t) => (
            <li key={t.name}>
              <code>{t.name}</code>
              <span>{cap(t.does)}</span>
              {line(t.proof)}
            </li>
          ))}
        </Fold>
      ))}
      <h2>Worth knowing</h2>
      <div className="fold plain">
        <i className={`dot ${audit.keys ? "never" : "asks"}`} />
        <b>{audit.keys ? `${audit.keys} leaked ${plural(audit.keys, "key", "keys")}` : "No leaked keys"}</b>
      </div>
      {audit.outside.length > 0 ? (
        <Fold
          head={
            <>
              <i className="dot reads" />
              <b>
                {audit.outside.length} outside {plural(audit.outside.length, "service", "services")}
              </b>
            </>
          }
        >
          {audit.outside.map((o) => (
            <li key={o.name}>
              <strong>{o.name}</strong>
              <span>{cap(o.what)}</span>
              {line(o.proof)}
            </li>
          ))}
        </Fold>
      ) : (
        <div className="fold plain">
          <i className="dot reads" />
          <b>No outside services</b>
        </div>
      )}
      {audit.wastes.length > 0 && (
        <Fold
          head={
            <>
              <i className="dot sometimes" />
              <b>
                {audit.wastes.length} {plural(audit.wastes.length, "way", "ways")} it wastes money
              </b>
            </>
          }
        >
          {audit.wastes.map((w) => (
            <li key={w.what}>
              <strong>{w.what}</strong>
              <span>{w.why}</span>
              {line(w.proof)}
            </li>
          ))}
        </Fold>
      )}
    </section>
  );
}
