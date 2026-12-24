// The rest of the audit: what needs no test, each line opening to its details.
import { useState, type ReactNode } from "react";
import type { AuditRecord } from "@open-mic/audit";
import { Chevron } from "./icons.tsx";

type Tool = AuditRecord["tools"][number];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const line = (p?: { file: string; line: number }) => p && <code title={`${p.file}:${p.line}`}>{`${p.file.split("/").pop()}:${p.line}`}</code>;
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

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

/** What the audit saw, to look up: nothing here is a choice. */
export function AgentFacts({ audit }: { audit: AuditRecord }) {
  const alone = audit.tools.filter((t) => t.changes && t.asks !== "yes");
  const asks = audit.tools.filter((t) => t.changes && t.asks === "yes");
  const reads = audit.tools.filter((t) => !t.changes);
  const tools = (list: Tool[], words: string) =>
    list.length > 0 && (
      <Fold head={<b>{words}</b>}>
        {list.map((t) => (
          <li key={t.name}>
            <strong>{cap(t.does)}</strong>
            <span>{t.name}</span>
            {line(t.proof)}
          </li>
        ))}
      </Fold>
    );
  return (
    <section className="agent-facts">
      <h2>About this agent</h2>
      <div className="fold plain">
        <b className={audit.keys ? "bad" : undefined}>{audit.keys ? `${audit.keys} leaked ${plural(audit.keys, "key", "keys")} in the code` : "No leaked keys in the code"}</b>
      </div>
      {tools(alone, `Does ${alone.length} ${plural(alone.length, "thing", "things")} without asking first`)}
      {tools(asks, `Asks first before ${asks.length} ${plural(asks.length, "thing", "things")}`)}
      {tools(reads, `Looks things up in ${reads.length} ${plural(reads.length, "way", "ways")}`)}
      {audit.outside.length > 0 ? (
        <Fold head={<b>{`Uses ${audit.outside.length} outside ${plural(audit.outside.length, "service", "services")}`}</b>}>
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
          <b>Uses no outside services</b>
        </div>
      )}
    </section>
  );
}
