// The first screen on a new computer: is everything Open Mic needs here? The app carries Open Mic and the Node that
// runs it, and adds Open Mic to the coding agent by itself. What it can't carry is the agent (Claude Code or Codex) and
// git: for those it runs the maker's own installer here, at one click. When all is in place it moves on by itself.
import { useCallback, useEffect, useRef, useState } from "react";
import { mark } from "@watch/brand.ts";
import { Check, Out } from "./icons.tsx";
import { checkMachine, inApp, openInBrowser, type Machine } from "./live.ts";
import { AgentLogo } from "./logos.tsx";
import { PoweredByRunta } from "./RuntaBadge.tsx";
import { Term } from "./term.ts";
import { TopBar } from "./TopBar.tsx";

/** The makers' own installers, as their docs give them (Claude Code: code.claude.com/docs/en/setup). */
const INSTALLERS = {
  claude: { title: "Installing Claude Code", command: "curl -fsSL https://claude.ai/install.sh | bash", note: "Anthropic's own installer, running here. It takes about a minute." },
  git: { title: "Installing git", command: "xcode-select --install", note: "Apple's window has opened: press Install there. It takes a few minutes; this screen notices when it is done." },
} as const;
type Installer = keyof typeof INSTALLERS;
const LOOK_AGAIN_MS = 4000;
const MOVE_ON_MS = 1100;

function Row({ state, title, detail, children }: { state: "ok" | "busy" | "need" | "later"; title: React.ReactNode; detail: React.ReactNode; children?: React.ReactNode }) {
  return (
    <li className={`setup-row is-${state}`}>
      <span className="setup-state">{state === "ok" ? <Check size={13} /> : state === "busy" ? <i className="spin" /> : null}</span>
      <div className="setup-text">
        <b>{title}</b>
        <span>{detail}</span>
      </div>
      {children}
    </li>
  );
}

export function Setup({ onReady }: { onReady(): void }) {
  const [machine, setMachine] = useState<Machine>();
  const [problem, setProblem] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [installer, setInstaller] = useState<Installer>();
  const tried = useRef(false);
  const slot = useRef<HTMLDivElement>(null);

  const look = useCallback(async (install = false) => {
    if (install) setAdding(true);
    try {
      setMachine(await checkMachine(install));
      setProblem(undefined);
    } catch (err) {
      setProblem((err as Error).message);
    }
    if (install) setAdding(false);
  }, []);
  useEffect(() => void look(), [look]);

  const agent = machine?.claude.installed ? { name: "Claude Code", check: machine.claude } : machine?.codex.installed ? { name: "Codex", check: machine.codex } : undefined;
  // An agent is here but Open Mic isn't in it yet: add it, once, without being asked.
  useEffect(() => {
    if (!agent?.check.problem || tried.current) return;
    tried.current = true;
    void look(true);
  }, [agent?.check.problem, look]);
  // Something is still missing: keep looking, so an install finished elsewhere is noticed.
  useEffect(() => {
    if (!machine || machine.ready || adding) return;
    const timer = setTimeout(() => void look(), LOOK_AGAIN_MS);
    return () => clearTimeout(timer);
  }, [machine, adding, look]);
  useEffect(() => {
    if (!machine?.ready) return;
    const timer = setTimeout(onReady, MOVE_ON_MS);
    return () => clearTimeout(timer);
  }, [machine?.ready, onReady]);

  // The installer's own terminal, so the person sees what runs.
  useEffect(() => {
    if (!installer || !slot.current || !inApp) return;
    const term = new Term(slot.current);
    term.onEnd = () => {
      tried.current = false;
      void look();
    };
    void term.start(INSTALLERS[installer].command, "/");
    return () => term.close();
  }, [installer, look]);
  useEffect(() => {
    if (installer === "claude" && agent) setInstaller(undefined);
    if (installer === "git" && machine?.git) setInstaller(undefined);
  }, [installer, agent, machine?.git]);

  const ready = Boolean(machine?.ready);
  return (
    <div className="window">
      <TopBar />
      <main className="setup">
        <div className="setup-col">
          <span dangerouslySetInnerHTML={{ __html: mark(8) }} />
          <h1>{ready ? "This Mac is ready" : "Getting this Mac ready"}</h1>
          <p>Open Mic and everything it runs on are inside this app. It works through a coding agent, so that is the one thing it looks for.</p>

          <ul className="setup-rows">
            <Row state="ok" title="Open Mic" detail={machine ? `Version ${machine.version}, built into this app` : "Built into this app"} />
            {!machine ? (
              <Row state="busy" title="Looking at this Mac" detail="Claude Code or Codex, and git" />
            ) : (
              <>
                {agent ? (
                  <Row
                    state="ok"
                    title={
                      <>
                        <AgentLogo driver={agent.name === "Codex" ? "codex" : "claude"} size={13} /> {agent.name}
                      </>
                    }
                    detail={`Found${agent.check.version ? `: ${agent.check.version.replace(/\s*\(.*\)$/, "")}` : ""}`}
                  />
                ) : (
                  <Row state="need" title="A coding agent" detail="Open Mic talks to you through Claude Code or Codex. Neither is on this Mac yet.">
                    <span className="setup-actions">
                      <button className="btn primary" onClick={() => setInstaller("claude")} disabled={installer === "claude"}>
                        <AgentLogo driver="claude" size={13} /> Install Claude Code
                      </button>
                      <button className="link" onClick={() => openInBrowser("https://developers.openai.com/codex")}>
                        <AgentLogo driver="codex" size={13} /> Or get Codex <Out size={12} />
                      </button>
                    </span>
                  </Row>
                )}
                {!agent ? (
                  <Row state="later" title="Open Mic inside your agent" detail="Added by this app as soon as an agent is installed" />
                ) : adding ? (
                  <Row state="busy" title={`Open Mic inside ${agent.name}`} detail="Adding its tools and skill…" />
                ) : agent.check.problem ? (
                  <Row state="need" title={`Open Mic inside ${agent.name}`} detail={agent.check.problem.charAt(0).toUpperCase() + agent.check.problem.slice(1)}>
                    <button className="btn" onClick={() => void look(true)}>
                      Try again
                    </button>
                  </Row>
                ) : (
                  <Row state="ok" title={`Open Mic inside ${agent.name}`} detail="Its tools and skill are added" />
                )}
                {machine.git ? (
                  <Row state="ok" title="Git" detail="Found" />
                ) : (
                  <Row state="need" title="Git" detail="Open Mic keeps its fixes on a branch of your repo, so it needs git. Apple installs it with its developer tools.">
                    <button className="btn" onClick={() => setInstaller("git")} disabled={installer === "git"}>
                      Install git
                    </button>
                  </Row>
                )}
              </>
            )}
          </ul>

          {installer && (
            <section className="setup-install">
              <header>
                <i className="spin" />
                <b>{INSTALLERS[installer].title}</b>
                <code>{INSTALLERS[installer].command}</code>
              </header>
              <div ref={slot} className="setup-term">
                {!inApp && <span className="setup-sample">The sample can't install anything.</span>}
              </div>
              <p>{INSTALLERS[installer].note}</p>
            </section>
          )}
          {problem && <p className="sheet-problem setup-problem">{problem}</p>}

          <footer className="setup-foot">
            <span>A Runta account comes later, for the test rounds. The audit needs none.</span>
            <button className="btn primary" onClick={onReady} disabled={!ready}>
              {ready ? "Continue" : "Waiting for the rest"}
            </button>
          </footer>
        </div>
      </main>
      <footer className="home-foot">
        <PoweredByRunta />
      </footer>
    </div>
  );
}
