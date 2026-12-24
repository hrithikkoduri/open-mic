// The sample's audits: real ones, of three open-source agents, as the audit agent handed them in. And one question asked of
// the first afterwards, with its answer, so the page can be tried without an agent running.
import type { AuditRecord, Finding } from "@open-mic/audit";
import type { ClaudeEvent } from "@open-mic/core";
import type { Agent } from "./Home.tsx";
import { sampleSessions } from "./sample.ts";
import audits from "./sample-audits.json";

const [triage, dexter, researcher, coder] = audits as AuditRecord[];
const sessions = (...names: string[]) => sampleSessions.filter((s) => names.includes(s.playground ?? ""));

export const sampleAgents: Agent[] = [
  { folder: "/Users/you/dev/airline-agent", name: triage.agent.name, audit: triage, sessions: sessions("booking-safety", "refund-rules", "seat-changes") },
  { folder: "/Users/you/dev/dexter", name: dexter.agent.name, audit: dexter, sessions: sessions("wrong-alert") },
  { folder: "/Users/you/dev/mini-swe-agent", name: coder.agent.name, audit: coder, sessions: [] },
];
/** The one New reads in the sample. */
export const sampleNext: Agent = { folder: "/Users/you/Open Mic/open_deep_research", name: researcher.agent.name, audit: researcher, sessions: [] };
export const SAMPLE_LINK = `github.com/${researcher.repo!.slug}`;

export const SAMPLE_QUESTIONS = ["What if someone changes their mind after rebooking?", "Can it see another customer's booking?", "What does it do when it isn't sure?"];

const at = (ms: number) => new Date(Date.now() + ms).toISOString();
const where = "laptop" as const;
type Later = { after: number; event?: () => ClaudeEvent; finding?: Omit<Finding, "id"> };

/** What happens after a question, in order. Only the first one has a real answer here. */
export function sampleAnswer(question: string): Later[] {
  if (question !== SAMPLE_QUESTIONS[0])
    return [
      {
        after: 900,
        event: () => ({
          at: at(0),
          where,
          kind: "say",
          text: "This is a sample, so nobody is reading the code. In the app, your own Claude Code or Codex answers here, and adds what it finds to the list.",
        }),
      },
    ];
  return [
    { after: 500, event: () => ({ at: at(0), where, kind: "status", now: "Reading how it books a new flight" }) },
    { after: 900, event: () => ({ at: at(0), where, kind: "tool", tool: "Read", title: "Opened airline/tools.py" }) },
    { after: 900, event: () => ({ at: at(0), where, kind: "tool", tool: "Grep", title: "Searched for a way to undo a booking" }) },
    {
      after: 1300,
      event: () => ({
        at: at(0),
        where,
        kind: "say",
        text: "**They can't get the old flight back.** Booking a new one replaces the trip, and none of its 11 tools can undo that. It doesn't warn anyone first.\n\nI added it to your list.",
      }),
      finding: {
        rule: "It warns you before a change it can't undo.",
        risk: "Booking a new flight replaces the old trip, and nothing can bring it back.",
        scenario: "Someone rebooks, then says “actually, put me back on my first flight.”",
        proof: [{ file: "python-backend/airline/tools.py", line: 314 }],
        question,
        from: "asked",
        added_at: at(0),
        sessions: [],
      },
    },
  ];
}
/** What it opens on that first read. */
export const SAMPLE_READING = ["README.md", "deep_researcher.py", "configuration.py", "utils.py", "prompts.py", "state.py"];
