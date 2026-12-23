// "Your move": everything that is yours to do now, in order, as the CLI lists it (runner window-view.ts todos). Signing
// in to Runta and adding a key are forms right here: the key is typed into a hidden field, checked with its provider by
// the CLI, and saved to Runta. It never shows, and never goes on a command line.
import { useState } from "react";
import type { FormMeta, Submitted, Todo } from "./live.ts";
import { Check, Lock, Out } from "./icons.tsx";

export interface MoveActions {
  /** Checks and saves a form's value. */
  submit(form: string, value: string): Promise<Submitted>;
  confirmPlan(): Promise<void>;
  showPlan(): void;
  answer(): void;
  open(url: string): void;
  /** The session's work is on Runta: go there. */
  reopen?(): void;
}

function KeyForm({ form, actions }: { form: FormMeta; actions: MoveActions }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Submitted>();
  const go = async () => {
    if (!value.trim() || busy) return;
    setBusy(true);
    setResult(undefined);
    const r = await actions.submit(form.id, value.trim());
    setBusy(false);
    setResult(r);
    if (r.ok) setValue("");
  };
  if (result?.ok)
    return (
      <div className="form done">
        <Check /> <b>{result.saved}</b>
        {result.notes?.map((n) => (
          <p key={n}>{n}</p>
        ))}
      </div>
    );
  return (
    <div className="form">
      <h3>{form.title}</h3>
      <p className="form-about">{form.about}</p>
      <ol className="form-steps">
        {form.steps.map((s, i) => (
          <li key={i}>
            <span>{i + 1}</span>
            <div>
              <b>{s.label}</b>
              {s.link ? (
                <button className="link" onClick={() => actions.open(s.link!)}>
                  {s.detail} <Out size={12} />
                </button>
              ) : (
                <em>{s.detail}</em>
              )}
              {s.note && <em>{s.note}</em>}
            </div>
          </li>
        ))}
      </ol>
      <form
        className="form-field"
        onSubmit={(e) => {
          e.preventDefault();
          void go();
        }}
      >
        <input type="password" value={value} placeholder={form.input} onChange={(e) => setValue(e.target.value)} autoComplete="off" spellCheck={false} />
        <button className="btn primary" disabled={!value.trim() || busy}>
          {busy ? form.checking : "Check and save"}
        </button>
      </form>
      {result?.refused && <p className="form-refused">{result.refused}</p>}
      <p className="form-kept">
        <Lock size={13} /> {form.kept.join(" ")}
      </p>
    </div>
  );
}

/** A step's words as the app says them: the plan is confirmed with a button here, not in the terminal panel's tab. */
const words = (t: Todo) => (/^Confirm the plan/.test(t.text) ? "Confirm the plan" : t.text);

export function Moves({ todos, forms, confirm, waiting, actions }: { todos: Todo[]; forms: FormMeta[]; confirm: boolean; waiting?: string; actions: MoveActions }) {
  const [confirming, setConfirming] = useState(false);
  const list: Todo[] = todos.length ? todos : waiting ? [{ text: waiting }] : [];
  if (!list.length) return null;
  const login = forms.find((f) => f.id === "login");
  const keys = forms.filter((f) => f.id !== "login");
  return (
    <section className="now yours">
      <div className="eyebrow">Your move</div>
      <ol className="moves">
        {list.map((t, i) => {
          const isConfirm = confirm && /^Confirm the plan/.test(t.text);
          return (
            <li key={i}>
              <h2>{words(t)}</h2>
              {t.why && <p>{t.why}</p>}
              {t.command === "open-mic login" && login && <KeyForm form={login} actions={actions} />}
              {t.command === "open-mic keys" && keys.map((f) => <KeyForm key={f.id} form={f} actions={actions} />)}
              <div className="move-actions">
                {t.url && (
                  <button className="btn primary" onClick={() => actions.open(t.url!)}>
                    Open the page <Out size={13} />
                  </button>
                )}
                {isConfirm && (
                  <>
                    <button className="btn" onClick={actions.showPlan}>
                      Read the plan
                    </button>
                    <button
                      className="btn primary"
                      disabled={confirming}
                      onClick={async () => {
                        setConfirming(true);
                        await actions.confirmPlan();
                      }}
                    >
                      {confirming ? "Confirmed" : "Confirm the plan"}
                    </button>
                  </>
                )}
                {t.command === "press c" && actions.reopen && (
                  <button className="btn primary" onClick={actions.reopen}>
                    Go there
                  </button>
                )}
                {!t.command && !t.url && !isConfirm && waiting && i === 0 && (
                  <button className="btn primary" onClick={actions.answer}>
                    Answer in the conversation
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
