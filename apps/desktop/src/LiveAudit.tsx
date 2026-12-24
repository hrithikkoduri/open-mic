// A real agent's audit. The page shows what is in its folder; the coding agent starts only when there is something for it to
// do: reading the agent, or the first question. It then stays, in a real terminal here, until the page is left.
import { useEffect, useMemo, useRef, useState } from "react";
import type { Picked } from "@open-mic/audit";
import { spoken } from "@watch/view.ts";
import { AuditPage } from "./AuditPage.tsx";
import type { Agent } from "./Home.tsx";
import { openAudit, readDoc, useStudio } from "./live.ts";
import type { Driver, Opened, Session } from "./sessions.ts";
import { useTerm } from "./use-term.ts";

/** Questions any agent's owner might have; the coding agent answers from this agent's code. */
const QUESTIONS = ["What happens when something it calls fails?", "Can one person see another person's data?", "What does it do when it isn't sure?"];
export function LiveAudit({
  agent,
  driver,
  begin,
  note,
  onTest,
  onOpen,
  onBack,
  onShutdown,
}: {
  agent: Agent;
  driver: Driver;
  /** Just added: what the coding agent does at once. */ begin?: "read" | "pick-up";
  note?: string;
  onTest(p: Picked): void;
  onOpen(s: Session): void;
  onBack(): void;
  onShutdown(): void;
}) {
  const { folder } = agent;
  const [since, setSince] = useState(0);
  const [opened, setOpened] = useState<Opened>();
  const [readFrom, setReadFrom] = useState<number>();
  const [refused, setRefused] = useState<string>();
  const running = useTerm(opened, folder);
  const { answer, problem } = useStudio(folder, undefined, since, undefined, undefined, Boolean(opened));
  const audit = answer?.audit ?? agent.audit;
  const read = readFrom !== undefined && audit !== undefined && Date.parse(audit.read_at) >= readFrom;
  const reading = readFrom !== undefined && !read && !running.ended;

  const start = async ({ question, pickUp }: { question?: string; pickUp?: boolean } = {}) => {
    setRefused(undefined);
    const now = Date.now() - 1000;
    try {
      const next = await openAudit(folder, driver, { question, pickUp });
      setSince(now);
      setReadFrom(question || pickUp ? undefined : now);
      setOpened(next);
    } catch (err) {
      setRefused((err as Error).message);
    }
  };
  // An older version left only a report: it is shown until the agent is read again.
  const [report, setReport] = useState<string>();
  useEffect(() => {
    if (agent.reported_at) void readDoc(folder, undefined, "audit").then(setReport);
  }, [agent.reported_at, folder]);
  const begun = useRef(false);
  useEffect(() => {
    if (!begin || begun.current) return;
    begun.current = true;
    void start({ pickUp: begin === "pick-up" });
  });

  // A finding that joined since the page last looked: shown arriving.
  const count = audit?.findings.length ?? 0;
  const had = useRef(count);
  const [added, setAdded] = useState<number>();
  useEffect(() => {
    if (had.current && count > had.current) setAdded(audit?.findings.at(-1)?.id);
    had.current = count;
  }, [count, audit]);
  const events = useMemo(() => spoken(answer?.run.claude ?? []), [answer?.run.claude]);

  return (
    <AuditPage
      name={agent.name}
      audit={audit}
      report={report}
      reading={reading ? (answer?.opened ?? []) : undefined}
      sessions={agent.sessions}
      driver={driver}
      events={events}
      suggestions={QUESTIONS}
      added={added}
      changed={agent.changed}
      pickingUp={begin === "pick-up" && !refused && !running.ended}
      problem={refused ?? problem ?? note ?? (readFrom && running.ended && !read ? "The reading stopped before it was done. Read it again, or look at the terminal for why." : undefined)}
      terminal={opened ? <div ref={running.slot} className="term-host" /> : <div className="terminal-note">Your coding agent starts here when you ask something.</div>}
      terminalNeeded={running.needed}
      onRead={() => void start()}
      onAsk={(question) => (opened && !running.ended ? running.send(question) : void start({ question }))}
      onPick={(index) => running.send(String(index + 1))}
      onTest={onTest}
      onOpen={onOpen}
      onBack={onBack}
      onShutdown={onShutdown}
    />
  );
}
