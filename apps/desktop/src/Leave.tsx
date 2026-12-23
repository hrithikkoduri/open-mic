// Leaving, in one place: the Leave menu in a session's bar, and the sheet that says exactly what finishing a session
// or shutting Open Mic down will delete, lose and keep before anything happens (the CLI works it out: live.ts leavePlan).
import { useEffect, useRef, useState } from "react";
import { Check, Chevron, Door, Down, Flag, Minus, Power, Trash, Warn } from "./icons.tsx";
import { leaveNow, leavePlan, type LeaveLine, type LeavePlan, type LeaveWhat } from "./live.ts";

export function LeaveMenu({ agent, onRunta, canFinish, onStepAway, onEnd }: { agent: string; onRunta: boolean; canFinish: boolean; onStepAway(): void; onEnd(what: LeaveWhat): void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", key);
    };
  }, [open]);
  const pick = (go: () => void) => () => {
    setOpen(false);
    go();
  };
  return (
    <div className="leave" ref={box}>
      <button className="btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        Leave{" "}
        <span className={`caret${open ? " open" : ""}`}>
          <Chevron size={12} />
        </span>
      </button>
      {open && (
        <div className="leave-menu" role="menu">
          <button role="menuitem" onClick={pick(onStepAway)}>
            <Door />
            <span>
              <b>Step away</b>
              <em>{onRunta ? "The run keeps going on Runta. Come back to it any time." : `${agent} stops on this Mac. The audit and plan are saved, so you pick up where you left off.`}</em>
            </span>
          </button>
          {canFinish && (
            <button role="menuitem" onClick={pick(() => onEnd("finish"))}>
              <Flag />
              <span>
                <b>Finish this session</b>
                <em>{onRunta ? "Saves the plan, results, report and fixes to this Mac, then deletes its two computers on Runta." : "Marks it finished and keeps its folder in your repo."}</em>
              </span>
            </button>
          )}
          <button role="menuitem" className="danger" onClick={pick(() => onEnd("shutdown"))}>
            <Power />
            <span>
              <b>Shut down Open Mic for this repo</b>
              <em>Deletes every computer this repo has on Runta, and the keys Open Mic stored. For when you are done here.</em>
            </span>
          </button>
        </div>
      )}
    </div>
  );
}

const ICON: Record<LeaveLine["kind"], () => React.ReactNode> = {
  delete: () => <Trash />,
  lost: () => <Warn />,
  unknown: () => <Warn />,
  remove: () => <Minus />,
  keep: () => <Check />,
  bring: () => <Down />,
  start: () => <Power />,
};
const WORD: Record<LeaveLine["kind"], string> = { delete: "Deleted", lost: "Lost", unknown: "Not known", remove: "Removed", keep: "Kept", bring: "Saved", start: "First" };

/** What will happen, then doing it, then what was done. Nothing changes until the person presses the button. */
export function LeaveSheet({ repo, what, playground, onClose, onDone }: { repo: string; what: LeaveWhat; playground?: string; onClose(): void; onDone(): void }) {
  const [plan, setPlan] = useState<LeavePlan>();
  const [problem, setProblem] = useState<string>();
  const [doing, setDoing] = useState(false);
  const [done, setDone] = useState<string[]>();
  useEffect(() => {
    let gone = false;
    leavePlan(repo, what, playground).then(
      (p) => !gone && setPlan(p),
      (err: Error) => !gone && setProblem(err.message),
    );
    return () => {
      gone = true;
    };
  }, [repo, what, playground]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && !doing && (done ? onDone() : onClose());
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [doing, done, onClose, onDone]);

  const finish = what === "finish";
  const name = repo.split("/").pop();
  const go = async () => {
    setDoing(true);
    setProblem(undefined);
    try {
      setDone(await leaveNow(repo, what, playground));
    } catch (err) {
      setProblem((err as Error).message);
    }
    setDoing(false);
  };
  return (
    <div className="sheet-back" onPointerDown={(e) => e.target === e.currentTarget && !doing && (done ? onDone() : onClose())}>
      <div className="sheet" role="dialog" aria-modal="true">
        <header>
          <span className={`sheet-icon${finish ? "" : " danger"}`}>{finish ? <Flag size={18} /> : <Power size={18} />}</span>
          <div>
            <h2>{done ? (finish ? `${playground} is finished` : "Open Mic is shut down for this repo") : finish ? `Finish ${playground}?` : `Shut down Open Mic for ${name}?`}</h2>
            {!done && (
              <p>
                {finish
                  ? "Its work is saved to this Mac first. Then its computers on Runta are deleted, so nothing keeps billing."
                  : "This ends everything Open Mic has running for this repo. Your repo itself is not touched."}
              </p>
            )}
          </div>
        </header>
        {done ? (
          <ul className="sheet-lines">
            {done.map((line) => (
              <li key={line} className="kind-bring">
                <Check />
                <span>{line}</span>
              </li>
            ))}
            {!done.length && (
              <li className="kind-keep">
                <Check />
                <span>There was nothing to delete.</span>
              </li>
            )}
          </ul>
        ) : plan?.already ? (
          <p className="sheet-note">{playground} is already finished.</p>
        ) : plan ? (
          <ul className="sheet-lines">
            {plan.lines.map((line) => (
              <li key={line.text} className={`kind-${line.kind}`}>
                {ICON[line.kind]()}
                <span>
                  <b>{WORD[line.kind]}</b>
                  {line.text}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          !problem && (
            <p className="sheet-note">
              <i className="spin" /> Looking at what is on Runta…
            </p>
          )
        )}
        {problem && <p className="sheet-problem">{problem}</p>}
        <footer>
          {done ? (
            <button className="btn primary" onClick={onDone}>
              Back to sessions
            </button>
          ) : (
            <>
              <button className="btn" onClick={onClose} disabled={doing}>
                Cancel
              </button>
              <button className={`btn ${finish ? "primary" : "danger"}`} onClick={go} disabled={!plan || plan.already || doing}>
                {doing ? (
                  <>
                    <i className="spin" /> {finish ? "Saving and deleting…" : "Shutting down…"}
                  </>
                ) : finish ? (
                  "Finish session"
                ) : plan?.computers ? (
                  `Delete ${plan.computers} computer${plan.computers === 1 ? "" : "s"} and shut down`
                ) : (
                  "Shut down"
                )}
              </button>
            </>
          )}
        </footer>
      </div>
    </div>
  );
}
