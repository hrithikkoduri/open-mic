// One agent on the home: its face, what it does, what it can change, and how much of what was found has been tested.
import type { Finding } from "@open-mic/audit";
import { AgentFace } from "@watch/face.tsx";
import { KINDS } from "./AgentFacts.tsx";
import type { Agent } from "./Home.tsx";
import { Folder } from "./icons.tsx";
import { GithubLogo } from "./logos.tsx";

const PASSING = 0.9;

/** A finding's mark: hollow until tested, amber while it is, then green or red for how its last session ended. */
function testedAs(f: Finding, agent: Agent): "no" | "going" | "pass" | "fail" {
  const mine = agent.sessions.filter((s) => f.sessions.includes(s.playground ?? ""));
  const done = mine.findLast((s) => s.kind === "finished");
  if (done) return (done.progress?.rounds.at(-1) ?? 0) >= PASSING ? "pass" : "fail";
  return mine.length ? "going" : "no";
}

/** A folder as its owner knows it: from home, and only its last two parts when it is a long way down. */
const shortFolder = (path: string) => {
  const p = path.replace(/^\/Users\/[^/]+\//, "~/");
  const parts = p.split("/");
  return parts.length > 4 ? `…/${parts.slice(-2).join("/")}` : p;
};

export function AgentCard({ agent, onOpen }: { agent: Agent; onOpen(): void }) {
  const { audit } = agent;
  const marks = audit?.findings.map((f) => ({ id: f.id, rule: f.rule, as: testedAs(f, agent) })) ?? [];
  const tested = marks.filter((m) => m.as === "pass" || m.as === "fail").length;
  const slug = agent.slug ?? audit?.repo?.slug;
  return (
    <button className="agent-card" onClick={onOpen}>
      <header>
        <AgentFace size={52} name={agent.name} />
        <span>
          <b>{agent.name}</b>
          <em title={slug ?? agent.folder}>
            {slug ? <GithubLogo size={12} /> : <Folder size={13} />}
            <span>{slug ?? shortFolder(agent.folder)}</span>
          </em>
        </span>
      </header>
      <p>{audit?.agent.about ?? (agent.reported_at ? "Read by an older version. Read it again to see what to test." : "Not read yet. Open it to find out what could go wrong.")}</p>
      {audit && audit.tools.length > 0 && (
        <span className="agent-tools" title={KINDS.flatMap((k) => (audit.tools.some(k.is) ? [`${audit.tools.filter(k.is).length} ${k.label(audit.tools.filter(k.is).length)}`] : [])).join("\n")}>
          {KINDS.flatMap((k) => audit.tools.filter(k.is).map((t) => <i key={t.name} className={k.key} />))}
        </span>
      )}
      <footer>
        <span>{!audit ? "Read it" : !marks.length ? "Nothing to test" : tested ? `${tested} of ${marks.length} tested` : `${marks.length} to test`}</span>
        <span className="agent-marks">
          {marks.map((m) => (
            <i key={m.id} className={m.as} title={m.rule} />
          ))}
        </span>
      </footer>
    </button>
  );
}
