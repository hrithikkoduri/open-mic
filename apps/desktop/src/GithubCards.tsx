// The pull request, in the Run tab: connecting GitHub before the tests (or skipping it), and at the end opening it, seeing
// who opened it, and sending it on to the owners of a repo that was forked. The CLI settles how (runta github-target.ts).
import { useEffect, useRef, useState } from "react";
import { Check, Out } from "./icons.tsx";
import type { GithubStep, Submitted } from "./live.ts";
import { GithubLogo, RuntaLogo } from "./logos.tsx";

export interface GithubActions {
  /** connect, skip, want, open or send. */
  github(what: string): Promise<Submitted>;
  open(url: string): void;
}
const shortName = (slug: string) => slug.split("/").at(-1)!;

/** Runs one thing at a time, and keeps why it didn't work. */
function useAct(actions: GithubActions) {
  const [busy, setBusy] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const act = async (what: string) => {
    setBusy(what);
    setProblem(undefined);
    const r = await actions.github(what);
    setBusy(undefined);
    if (!r.ok) setProblem(r.refused ?? "That didn't work.");
    if (r.open) actions.open(r.open);
    return r;
  };
  return { busy, problem, act };
}

/** What is theirs to do so Runta can open the pull request. Goes away by itself once it is done on GitHub. */
export function GithubAsk({ step, actions }: { step: GithubStep; actions: GithubActions }) {
  const [waiting, setWaiting] = useState(false);
  const { busy, problem, act } = useAct(actions);
  useEffect(() => setWaiting(false), [step.ask]);
  const go = async () => {
    if (step.page) actions.open(step.page);
    else if (!(await act("connect")).ok) return;
    setWaiting(true);
  };
  const add = step.ask === "add";
  const steps = add
    ? [
        ["Tick the repo on GitHub", "Under Only select repositories"],
        ["Press Save", "This page carries on by itself"],
      ]
    : [
        ["Press Create fork on GitHub", "Your copy, for the fixes"],
        ["Come back here", "This page carries on by itself"],
      ];
  return (
    <div className="github-ask">
      <h2>
        <GithubLogo size={18} />
        {add ? `Let Runta reach ${shortName(step.target ?? step.repo)}` : step.ask === "fork" ? `Fork ${shortName(step.repo)} to your GitHub` : "Connect GitHub to get the fixes as a pull request"}
      </h2>
      {step.ask === "connect" ? (
        <ul className="form-kept">
          {["Runta opens the pull request for you.", "It only reaches the repos you pick.", "Nothing is merged without you."].map((p) => (
            <li key={p}>
              <Check size={12} /> {p}
            </li>
          ))}
        </ul>
      ) : (
        <ol className="form-steps">
          {steps.map(([b, em], i) => (
            <li key={b}>
              <span>{i + 1}</span>
              <div>
                <b>{b}</b>
                <em>{em}</em>
              </div>
            </li>
          ))}
        </ol>
      )}
      {problem && <p className="form-refused">{problem}</p>}
      <div className="move-actions">
        {waiting ? (
          <>
            <span className="github-wait">
              <i className="spin" /> Waiting for you on GitHub
            </span>
            <button className="link" onClick={() => void go()}>
              Open it again <Out size={11} />
            </button>
          </>
        ) : (
          <button className="btn primary" disabled={Boolean(busy)} onClick={() => void go()}>
            {add ? "Add this repo" : step.ask === "fork" ? "Fork it on GitHub" : "Connect GitHub"} <Out size={13} />
          </button>
        )}
        <button className="quiet" disabled={Boolean(busy)} onClick={() => void act("skip")}>
          {add && step.login ? "Use my own GitHub login" : "Skip for now"}
        </button>
      </div>
    </div>
  );
}

/** How it is settled, before the tests start. */
export function GithubSettled({ step }: { step: GithubStep }) {
  const on = step.fork_of ? `your fork, ${step.target},` : (step.target ?? step.repo);
  return (
    <section className="now github-card">
      <h2>
        <GithubLogo size={18} />
        {step.via === "none" ? "No pull request for now" : step.via === "runta" ? "GitHub is connected" : "Your own GitHub login is used"}
      </h2>
      <p>
        {step.via === "none"
          ? "The tests run as planned, and the fixes are saved on this Mac. You can connect GitHub at the end."
          : `${step.via === "runta" ? "Runta opens the pull request" : "The pull request opens"} on ${on} when the tests are over.`}
      </p>
    </section>
  );
}

/** The pull request is open. On a fork, it can go on to the original owners, only when the user says so. */
export function PullRequest({ pr, step, actions }: { pr: { url: string; number: number }; step?: GithubStep; actions: GithubActions }) {
  const [asking, setAsking] = useState(false);
  const { busy, problem, act } = useAct(actions);
  const [sent, setSent] = useState(step?.sent);
  const on = step?.fork_of ? `your fork, ${step.target}` : step?.target;
  const send = async () => {
    const r = await act("send");
    if (!r.ok) return;
    setAsking(false);
    if (r.saved) setSent(r.saved);
  };
  return (
    <section className="now phase-done github-card">
      <div className="eyebrow">Done</div>
      <h2>Pull request #{pr.number} is open</h2>
      {step?.via && step.via !== "none" && (
        <p className="github-by">
          {step.via === "runta" ? (
            <>
              <RuntaLogo size={14} /> Opened by Runta on {on}
            </>
          ) : (
            `Opened with your GitHub login on ${on}`
          )}
        </p>
      )}
      <div className="move-actions">
        <button className="btn primary" onClick={() => actions.open(pr.url)}>
          <GithubLogo /> Open the pull request <Out size={13} />
        </button>
        {sent ? (
          <button className="link" onClick={() => actions.open(sent)}>
            Sent to {step?.fork_of?.split("/")[0]} <Out size={11} />
          </button>
        ) : (
          step?.fork_of &&
          !asking && (
            <button className="quiet" onClick={() => setAsking(true)}>
              Send to the owners
            </button>
          )
        )}
      </div>
      {asking && !sent && (
        <div className="github-send">
          <p>This opens a public pull request on {step?.fork_of}, from your own GitHub account.</p>
          {problem && <p className="form-refused">{problem}</p>}
          <div>
            <button className="btn primary" disabled={Boolean(busy)} onClick={() => void send()}>
              {busy ? <i className="spin" /> : "Send it"}
            </button>
            <button className="btn" disabled={Boolean(busy)} onClick={() => setAsking(false)}>
              Not now
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/** The run is over and GitHub was skipped: the fixes are here, and the pull request is one step away. */
export function NoPullRequest({ step, here, actions }: { step: GithubStep; /** The session is finished: its work is on this Mac. */ here: boolean; actions: GithubActions }) {
  const { busy, problem, act } = useAct(actions);
  const opening = Boolean(step.wanted && step.via && step.via !== "none");
  // They asked for it, and it has just been settled how: open it, once.
  const tried = useRef(false);
  useEffect(() => {
    if (!opening || tried.current) return;
    tried.current = true;
    void act("open");
  }, [opening]);
  const working = busy === "open" || (opening && !problem);
  return (
    <section className="now phase-done github-card">
      {working && <i className="spin now-spin" />}
      <div className="eyebrow">Done</div>
      <h2>{working ? "Opening the pull request" : here ? "The fixes are saved on this Mac" : "The fixes are ready"}</h2>
      <p>{working ? "About half a minute." : (problem ?? "Connect GitHub to get them as a pull request.")}</p>
      {!working && (
        <div className="move-actions">
          <button className="btn primary" disabled={Boolean(busy)} onClick={() => void act(opening ? "open" : "want")}>
            <GithubLogo /> {problem ? "Try again" : "Open a pull request"}
          </button>
        </div>
      )}
    </section>
  );
}
