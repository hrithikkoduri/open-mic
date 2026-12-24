// A real agent's audit. The page shows what is in its folder; the coding agent starts only when there is something for it to
// do: reading the agent, or the first question. It then stays, in a real terminal here, until the page is left.
import { useEffect, useMemo, useRef, useState } from "react";
import type { ClaudeEvent } from "@open-mic/core";
import { AuditPage } from "./AuditPage.tsx";
import type { Agent } from "./Home.tsx";
import { openAudit, useStudio } from "./live.ts";
import type { Driver, Opened, Session } from "./sessions.ts";
import { useTerm } from "./use-term.ts";

/** Questions any agent's owner might have; the coding agent answers from this agent's code. */
const QUESTIONS = ["What happens when something it calls fails?", "Can one person see another person's data?", "What does it do when it isn't sure?"];
/** What the app itself says to start the coding agent (core audit.ts READ_AUDIT, ASK_AUDIT): only the person's words are shown. */
const OURS = /^Open Mic: (audit my agent|a question about my agent, for its audit:\s*)/;
const spoken = (events: ClaudeEvent[]) =>
  events.flatMap((e): ClaudeEvent[] => {
    if (e.kind !== "user") return [e];
    const text = e.text.replace(OURS, "");
    return text ? [{ ...e, text }] : [];
  });

export function LiveAudit({ agent, driver, readNow, onTest, onOpen, onBack, onShutdown }: { agent: Agent; driver: Driver; /** Just added: read it at once. */ readNow: boolean; onTest(finding: number): void; onOpen(s: Session): void; onBack(): void; onShutdown(): void }) {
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

  const start = async (question?: string) => {
    setRefused(undefined);
    const now = Date.now() - 1000;
    try {
      const next = await openAudit(folder, driver, question);
      setSince(now);
      setReadFrom(question ? undefined : now);
      setOpened(next);
    } catch (err) {
      setRefused((err as Error).message);
    }
  };
  const begun = useRef(false);
  useEffect(() => {
    if (!readNow || begun.current) return;
    begun.current = true;
    void start();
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
      name={folder.split("/").pop()!}
      audit={audit}
      reading={reading ? (answer?.opened ?? []) : undefined}
      sessions={agent.sessions}
      driver={driver}
      events={events}
      suggestions={QUESTIONS}
      added={added}
      problem={refused ?? problem ?? (readFrom && running.ended && !read ? "The reading stopped before it was done. Read it again, or look at the terminal for why." : undefined)}
      terminal={opened ? <div ref={running.slot} className="term-host" /> : <div className="terminal-note">Your coding agent starts here when you ask something.</div>}
      terminalNeeded={running.needed}
      onRead={() => void start()}
      onAsk={(question) => (opened && !running.ended ? running.send(question) : void start(question))}
      onPick={(index) => running.send(String(index + 1))}
      onTest={(f) => onTest(f.id)}
      onOpen={onOpen}
      onBack={onBack}
      onShutdown={onShutdown}
    />
  );
}
