// The user's GitHub repos, to pick an agent from. Without a GitHub login on this Mac they come from Runta, once GitHub is
// connected there (runner app-github.ts).
import { useCallback, useEffect, useState } from "react";
import { Back, Check, Lock, Out } from "./icons.tsx";
import { listRepos, openInBrowser, submitForm, type ReposAnswer } from "./live.ts";
import { GithubLogo } from "./logos.tsx";
import { KeyForm } from "./Moves.tsx";

const DAY = 86_400_000;
export function ago(iso: string | undefined, now = Date.now()): string {
  if (!iso) return "";
  const days = Math.floor((now - Date.parse(iso)) / DAY);
  if (days < 1) return "today";
  if (days < 2) return "yesterday";
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  return iso.slice(0, 4) === new Date(now).toISOString().slice(0, 4) ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : iso.slice(0, 4);
}

/** onPick: adds the agent; says why it can't. */
export function Repos({ onPick, onBack }: { onPick(link: string): Promise<string | undefined>; onBack(): void }) {
  const [got, setGot] = useState<ReposAnswer>();
  const [problem, setProblem] = useState<string>();
  const [find, setFind] = useState("");
  const [getting, setGetting] = useState<string>();
  const [waiting, setWaiting] = useState(false);
  const load = useCallback(
    () =>
      listRepos().then(
        (r) => (setGot(r), setProblem(undefined)),
        (err: Error) => setProblem(err.message),
      ),
    [],
  );
  useEffect(() => void load(), [load]);
  // On GitHub, connecting or adding a repo: look again every few seconds, and whenever they come back.
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => void load(), 5000);
    return () => clearInterval(timer);
  }, [waiting, load]);
  useEffect(() => {
    const back = () => void load();
    window.addEventListener("focus", back);
    return () => window.removeEventListener("focus", back);
  }, [load]);

  const connect = async () => {
    const r = await submitForm(got!.home, "github:connect");
    if (!r.ok) return setProblem(r.refused);
    if (r.open) openInBrowser(r.open);
    setWaiting(true);
  };
  const pick = async (slug: string) => {
    setGetting(slug);
    setProblem(await onPick(`github.com/${slug}`));
    setGetting(undefined);
  };

  if (got?.ask === "login" && got.login)
    return (
      <div className="gh-repos moves">
        <KeyForm form={got.login} actions={{ open: openInBrowser, submit: async (id, value) => submitForm(got.home, id, value).then((r) => (r.ok && void load(), r)) }} />
        <button className="quiet" onClick={onBack}>
          Use a link or a folder instead
        </button>
      </div>
    );
  if (got?.ask === "connect")
    return (
      <div className="gh-connect">
        <GithubLogo size={34} />
        <h2>Connect GitHub to see your repos</h2>
        <ul className="form-kept">
          {["You pick which repos Open Mic can see.", "Private repos work too.", "You can change it any time."].map((p) => (
            <li key={p}>
              <Check size={12} /> {p}
            </li>
          ))}
        </ul>
        {problem && <p className="start-problem">{problem}</p>}
        <button className="btn primary" onClick={() => void connect()}>
          {waiting ? (
            <>
              <i className="spin" /> Waiting for you on GitHub
            </>
          ) : (
            <>
              Connect GitHub <Out size={13} />
            </>
          )}
        </button>
        <button className="quiet" onClick={onBack}>
          Use a link or a folder instead
        </button>
      </div>
    );

  const shown = got?.repos.filter((r) => r.slug.toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <div className="gh-repos">
      <header>
        <button className="btn ghost small" aria-label="Back" onClick={onBack} disabled={Boolean(getting)}>
          <Back size={14} />
        </button>
        <h2>Your repos</h2>
      </header>
      <input className="gh-find" autoFocus placeholder="Find a repo" aria-label="Find a repo" spellCheck={false} value={find} onChange={(e) => setFind(e.target.value)} />
      <ul className="gh-list">
        {!shown && !problem && (
          <li className="none">
            <i className="spin" /> Looking on GitHub
          </li>
        )}
        {shown?.map((r) => {
          const [owner, name] = r.slug.split("/");
          return (
            <li key={r.slug}>
              <button disabled={Boolean(getting)} onClick={() => void pick(r.slug)}>
                <GithubLogo size={15} />
                <b>
                  <i>{owner}/</i>
                  {name}
                </b>
                {r.private && (
                  <em>
                    <Lock size={11} /> Private
                  </em>
                )}
                {getting === r.slug ? (
                  <em>
                    <i className="spin" /> Getting the code
                  </em>
                ) : (
                  <em>{ago(r.pushed_at)}</em>
                )}
              </button>
            </li>
          );
        })}
        {shown && !shown.length && <li className="none">No repo with that name</li>}
      </ul>
      {problem && <p className="start-problem">{problem}</p>}
      <footer>
        <span>Don't see it?</span>
        {got?.more ? (
          <button
            className="link"
            onClick={() => {
              openInBrowser(got.more!);
              setWaiting(true);
            }}
          >
            Add more repos on GitHub <Out size={11} />
          </button>
        ) : (
          <button className="link" onClick={onBack}>
            Paste its link instead
          </button>
        )}
      </footer>
    </div>
  );
}
