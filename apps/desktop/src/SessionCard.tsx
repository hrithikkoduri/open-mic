// One session on the home: whose agent, how each round went, and what it is on now, or what it wants from you.
import type { WatchRun } from "@open-mic/core";
import { AgentFace, Face } from "@watch/face.tsx";
import { money, prepare } from "@watch/view.ts";
import { standing } from "./Findings.tsx";
import type { Agent } from "./Home.tsx";
import { Arrow } from "./icons.tsx";
import { Place } from "./logos.tsx";
import type { Session } from "./sessions.ts";

type Progress = NonNullable<Session["progress"]>;
const FEWEST_BARS = 5;

/** A column a round: what passed in green from the ground up, what didn't in red, what never ran left empty. */
function Rounds({ tests }: { tests: NonNullable<Progress["tests"]> }) {
  const most = Math.max(...tests.map((t) => t.total), 1);
  const empty = Math.max(0, FEWEST_BARS - tests.length);
  return (
    <div className="bars" role="img" aria-label={tests.map((t, i) => `Round ${i + 1}: ${t.passed} of ${t.total} passed`).join(", ") || "No rounds yet"}>
      {tests.map((t, i) => (
        <span key={i} style={{ height: `${(t.total / most) * 100}%` }} title={`${t.tokens ? "Cheaper version" : `Round ${i + 1}`}: ${t.passed} of ${t.total} passed`}>
          <i className="bar-rest" style={{ flexGrow: t.total - t.passed - t.failed }} />
          <i className="bar-fail" style={{ flexGrow: t.failed }} />
          <i className="bar-pass" style={{ flexGrow: t.passed }} />
        </span>
      ))}
      {Array.from({ length: empty }, (_, i) => (
        <span key={`e${i}`} className="bar-none" />
      ))}
    </div>
  );
}

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function SessionCard({ agent, session, onOpen }: { agent: Agent; session: Session; onOpen(): void }) {
  const p = session.progress;
  const { words, tone } = standing(session);
  const about = agent.audit?.findings.filter((f) => f.sessions.includes(session.playground ?? "")) ?? [];
  const tests = p?.tests ?? [];
  // The score is the latest round of the agent as it is; trying the cheaper version on the same tests is not one.
  const last = tests.findLast((t) => !t.tokens && t.passed + t.failed > 0);
  // While a round is going, its score is out of what has run so far.
  const toGo = last && tone === "live" && last === tests.at(-1) ? last.total - last.passed - last.failed : 0;
  const cast = (p?.people ?? []).slice(0, 4);
  const model = prepare({ tasks: [], personas: cast, claude: [], rounds: [], commits: [] } as unknown as WatchRun);
  const line = session.problem ?? p?.asks ?? (p?.status ? sentence(p.status) : undefined);
  return (
    <button className={`session-card ${tone}`} onClick={onOpen}>
      <span className="session-faces">
        <AgentFace size={56} name={agent.name} awake={tone === "live"} />
      </span>
      <span className="session-what">
        <b>{about.length ? `${about[0].rule.replace(/\.$/, "")}${about.length > 1 ? `, and ${about.length - 1} more` : ""}` : agent.name}</b>
        <span className="session-where">
          <Place at={session.kind === "laptop" ? "laptop" : "playground"} size={13} />
          {about.length ? agent.name : session.kind === "laptop" ? "On this Mac" : "On Runta"}
          {p?.ago && ` · ${p.ago === "now" ? "just now" : p.ago}`}
        </span>
        {line && <span className={`session-line${p?.asks || session.problem ? " asks" : ""}`}>{line}</span>}
      </span>
      {cast.length > 0 && (
        <span className="session-cast" title={`Tested by ${cast.map((c) => c.name.split(" ")[0]).join(", ")}`}>
          {cast.map((c) => (
            <Face key={c.id} person={model.person("", c.id)} size={28} />
          ))}
        </span>
      )}
      <Rounds tests={tests} />
      <span className="session-score">
        {last ? (
          <>
            <b>
              {last.passed}
              <em> of {toGo ? last.passed + last.failed : last.total}</em>
            </b>
            <span>{toGo ? `pass, ${toGo} to go` : "pass"}</span>
          </>
        ) : (
          <span>No tests yet</span>
        )}
        {p && p.spent_usd > 0 && <span className="session-spent">{money(p.spent_usd)} spent</span>}
      </span>
      <span className="session-go">
        <span className={`state ${tone}`}>
          <i />
          {words}
        </span>
        <Arrow size={15} />
      </span>
    </button>
  );
}
