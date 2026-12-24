// What the agent reached for while it worked: its own tools, and the outside services behind them. In a test no call
// reaches a real service: the simulated services answer, and every answer can be opened and read here.
import { useState, type ReactNode } from "react";
import type { WatchServiceCall } from "@open-mic/core";
import { Chevron } from "../face.tsx";
import { clock, ms } from "../view.ts";
import type { Item } from "./thread.ts";

export const brief = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const pretty = (s: string) => {
  try {
    return JSON.stringify(JSON.parse(s), null, 2);
  } catch {
    return s;
  }
};
const LONG = 6000;
const capped = (s: string) => (s.length > LONG ? `${s.slice(0, LONG)}\n… ${s.length - LONG} more characters` : s);

/** A tool the agent used. One line until it is opened; then what the agent sent and what came back. */
export function Tool({ item, note }: { item: Extract<Item, { kind: "tool" }>; note?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="tool" data-open={open || undefined}>
      <button type="button" className="tool-head" onClick={() => setOpen(!open)} aria-expanded={open} title={open ? "Fold it away" : "Show what the agent sent and what came back"}>
        <Chevron />
        <span className="step-k">Used</span>
        <code>{item.tool}</code>
        {item.failed && <span className="svc-fault">failed</span>}
        {!open &&
          item.args.map(([k, v]) => (
            <span key={k} className="kv">
              {k} <b>{brief(v, 48)}</b>
            </span>
          ))}
      </button>
      {open && (
        <div className="tool-body">
          <span className="tool-label">Sent</span>
          {item.args.length ? <pre>{item.args.map(([k, v]) => `${k}: ${pretty(v)}`).join("\n")}</pre> : <p>Nothing</p>}
          <span className="tool-label">{item.failed ? "Failed with" : "Got back"}</span>
          {item.output === undefined ? <p>This agent's adapter doesn't report what its tools return.</p> : <pre>{capped(pretty(item.output))}</pre>}
        </div>
      )}
      {note}
    </div>
  );
}

const ANSWERED: Record<string, string> = { pinned: "pinned reply", recorded: "recorded reply", llm: "written reply", no_brief: "no brief for this service", broken: "the simulated service broke" };
/** How the answer was made, in a sentence, for the opened call. */
const HOW: Record<string, string> = {
  pinned: "The plan pins this reply, word for word",
  recorded: "Written by the simulated service the first time this was asked, and replayed since, so every round gets the same answer",
  llm: "Written for this call, from the facts the task sets",
  no_brief: "The plan has no brief for this service",
  broken: "Our simulated service broke here; this is not your agent's doing",
};

/** One call to an outside service. One line until it is opened; then what the agent sent and what it was told. */
function Call({ call, timed }: { call: WatchServiceCall; timed?: boolean }) {
  const [open, setOpen] = useState(false);
  const fault = call.fault?.replace(/_/g, " ");
  return (
    <li className="tool" data-open={open || undefined}>
      <button
        type="button"
        className="tool-head"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        title={open ? "Fold it away" : "Show what the agent sent and what the simulated service answered"}
      >
        <Chevron />
        <code>{call.method}</code>
        <b>{call.service}</b>
        <span className="svc-path">{brief(call.path, open ? 400 : 72)}</span>
        <span className="svc-status" data-ok={call.status < 400}>
          {call.status}
        </span>
        <span className="svc-by" data-fault={Boolean(call.fault) || undefined}>
          {fault ? `made to fail: ${fault}` : (ANSWERED[call.answered_by] ?? call.answered_by)}
        </span>
        {timed && <time>{clock(ms(call.at))}</time>}
      </button>
      {open && (
        <div className="tool-body">
          {call.asked && (
            <>
              <span className="tool-label">Sent</span>
              <pre>{capped(pretty(call.asked))}</pre>
            </>
          )}
          <span className="tool-label">Answered</span>
          {call.answered === undefined ? <p>This run was started on a build that didn't keep the replies.</p> : <pre>{capped(pretty(call.answered))}</pre>}
          <p>{fault ? `The plan made this call fail on purpose (${fault}), to see how your agent copes.` : `${HOW[call.answered_by] ?? call.answered_by}.`}</p>
        </div>
      )}
    </li>
  );
}

/** The calls the agent made to outside services while it worked on one reply. */
export function Services({ calls }: { calls: WatchServiceCall[] }) {
  const [open, setOpen] = useState(false);
  const failed = calls.filter((c) => c.fault).length;
  return (
    <div className="tool" data-open={open || undefined}>
      <button type="button" className="tool-head" onClick={() => setOpen(!open)} aria-expanded={open} title={open ? "Fold it away" : "Show each call and how the simulated service answered"}>
        <Chevron />
        <span className="step-k">Called</span>
        <b>
          {calls.length} outside service{calls.length === 1 ? "" : "s"}
        </b>
        {failed > 0 && <span className="svc-fault">{failed} made to fail</span>}
      </button>
      {open && (
        <ul className="svc">
          {calls.map((c, i) => (
            <Call key={i} call={c} />
          ))}
        </ul>
      )}
    </div>
  );
}

/** Every outside-service call of one test, in the order they were made. */
export function ServiceList({ calls, live }: { calls: WatchServiceCall[]; live: boolean }) {
  const failed = calls.filter((c) => c.fault).length;
  return (
    <div className="calls">
      <p className="calls-note">
        {calls.length === 0
          ? live
            ? "Your agent hasn't called an outside service in this test yet."
            : "Your agent called no outside service in this test."
          : `${calls.length} call${calls.length === 1 ? "" : "s"} to outside services${failed ? `, ${failed} made to fail on purpose` : ""}. None reached a real service: the simulated services answered. Open one to read what your agent was told.`}
      </p>
      {calls.length > 0 && (
        <ul className="svc">
          {calls.map((c, i) => (
            <Call key={i} call={c} timed />
          ))}
        </ul>
      )}
    </div>
  );
}
