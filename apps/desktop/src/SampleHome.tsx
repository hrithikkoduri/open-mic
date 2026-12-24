// The home and the audit page, played with the sample: real audits, a New that reads one more, and a question that adds
// a finding. Nothing here is live. What was added stays while a session is open and closed again (kept outside).
import { useEffect, useRef, useState } from "react";
import type { ClaudeEvent } from "@open-mic/core";
import { AuditPage } from "./AuditPage.tsx";
import { Home, type Agent } from "./Home.tsx";
import { sampleSessions } from "./sample.ts";
import { SAMPLE_LINK, SAMPLE_QUESTIONS, SAMPLE_READING, sampleAgents, sampleAnswer, sampleNext } from "./sample-audits.ts";
import type { Driver, Session } from "./sessions.ts";

let kept: { agents: Agent[]; open?: string } = {
  agents: new URLSearchParams(window.location.search).has("empty") ? [] : sampleAgents,
  open: sampleAgents.find((a) => a.folder.endsWith(`/${new URLSearchParams(window.location.search).get("agent")}`))?.folder,
};

export function SampleHome({ driver, onDriver, onOpen, onShutdown }: { driver: Driver; onDriver(d: Driver): void; onOpen(s: Session): void; onShutdown(): void }) {
  const [agents, setAgents] = useState(kept.agents);
  const [open, setOpen] = useState(kept.open);
  const [reading, setReading] = useState<string[]>();
  const [events, setEvents] = useState<ClaudeEvent[]>([]);
  const [added, setAdded] = useState<number>();
  useEffect(() => void (kept = { agents, open }), [agents, open]);
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  useEffect(() => () => timers.current.splice(0).forEach(clearTimeout), []);
  const later = (ms: number, run: () => void) => timers.current.push(setTimeout(run, ms));

  const read = (next: Agent) => {
    setEvents([]);
    setReading([]);
    setOpen(next.folder);
    SAMPLE_READING.forEach((f, i) => later(500 * (i + 1), () => setReading((r) => r && [...r, f])));
    later(500 * (SAMPLE_READING.length + 2), () => {
      setAgents((all) => [next, ...all.filter((a) => a.folder !== next.folder)]);
      setReading(undefined);
    });
  };
  const agent = agents.find((a) => a.folder === open);
  const ask = (question: string) => {
    setEvents((all) => [...all, { at: new Date().toISOString(), where: "laptop", kind: "user", text: question }]);
    let after = 0;
    for (const step of sampleAnswer(question)) {
      after += step.after;
      later(after, () => {
        if (step.event) setEvents((all) => [...all, step.event!()]);
        if (!step.finding || !agent) return;
        const id = agent.audit!.findings.length + 1;
        setAgents((all) => all.map((a) => (a.folder === agent.folder ? { ...a, audit: { ...a.audit!, findings: [...a.audit!.findings, { ...step.finding!, id }] } } : a)));
        setAdded(id);
      });
    }
  };

  if (!open || (!agent && !reading))
    return (
      <Home
        agents={agents}
        driver={driver}
        link={SAMPLE_LINK}
        onDriver={onDriver}
        onAudit={(a) => (setEvents([]), setAdded(undefined), setOpen(a.folder))}
        onSession={(_, s) => onOpen(s)}
        onLink={async (link) => (link.includes(SAMPLE_LINK.replace("github.com/", "")) ? void read(sampleNext) : "This is a sample: it can only read the link it started with.")}
        onFolder={async () => void read(sampleNext)}
      />
    );
  return (
    <AuditPage
      name={agent?.name ?? open.split("/").pop()!}
      audit={reading ? undefined : agent?.audit}
      reading={reading}
      sessions={agent?.sessions ?? []}
      driver={driver}
      events={events}
      suggestions={agent?.folder === sampleAgents[0].folder ? SAMPLE_QUESTIONS : SAMPLE_QUESTIONS.slice(2)}
      added={added}
      terminal={<div className="terminal-note">The agent's own terminal shows here. The sample has none.</div>}
      onRead={() => agent && read(agent)}
      onAsk={ask}
      onTest={() => onOpen({ ...sampleSessions.find((s) => s.kind === "new")!, opensAt: 0.06 })}
      onOpen={onOpen}
      onBack={() => (timers.current.splice(0).forEach(clearTimeout), setReading(undefined), setOpen(undefined))}
      onShutdown={onShutdown}
    />
  );
}
