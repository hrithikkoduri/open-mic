// "Your move": everything that is yours to do now, in order, as the CLI lists it (runner window-view.ts todos). Signing
// in to Runta and adding a key are forms right here: the key is typed into a hidden field, checked with its provider by
// the CLI, and saved to Runta. It never shows, and never goes on a command line.
import { useState } from "react";
import type { FormMeta, GithubStep, Submitted, Todo } from "./live.ts";
import { GithubAsk } from "./GithubCards.tsx";
import { Check, Out } from "./icons.tsx";

export interface MoveActions {
  /** Checks and saves a form's value. */
  submit(form: string, value: string): Promise<Submitted>;
  confirmPlan(): Promise<void>;
  showPlan(): void;
  answer(): void;
  open(url: string): void;
  /** What the user did about the pull request: connect, skip, want, open or send. */
  github(what: string): Promise<Submitted>;
  /** The session's work is on Runta: go there. */
  reopen?(): void;
}

export function KeyForm({ form, actions }: { form: FormMeta; actions: Pick<MoveActions, "submit" | "open"> }) {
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
      <h2>{form.title}</h2>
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
      <ul className="form-kept">
        {form.kept.map((k) => (
          <li key={k}>
            <Check size={12} /> {k}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The step the plan's own card covers (PlanCard.tsx). */
export const isConfirm = (t: Todo) => /^Confirm the plan/.test(t.text);

export function Moves({ todos, forms, github, waiting, actions }: { todos: Todo[]; forms: FormMeta[]; github?: GithubStep; waiting?: string; actions: MoveActions }) {
  const list: Todo[] = todos.length ? todos : waiting ? [{ text: waiting }] : [];
  if (!list.length) return null;
  const formsOf = (t: Todo) => (t.command === "open-mic login" ? forms.filter((f) => f.id === "login") : t.command === "open-mic keys" ? forms.filter((f) => f.id !== "login") : []);
  return (
    <section className="now yours">
      <div className="eyebrow">Your move</div>
      <ol className="moves">
        {list.map((t, i) => {
          // A key's own title says what it is for, so the step's line above it would only repeat it.
          const asks = formsOf(t);
          if (asks.length)
            return asks.map((f) => (
              <li key={f.id}>
                <KeyForm form={f} actions={actions} />
              </li>
            ));
          if (t.command === "github" && github)
            return (
              <li key="github">
                <GithubAsk step={github} actions={actions} />
              </li>
            );
          return (
            <li key={i}>
              <h2>{t.text}</h2>
              {t.why && <p>{t.why}</p>}
              <div className="move-actions">
                {t.url && (
                  <button className="btn primary" onClick={() => actions.open(t.url!)}>
                    Open the page <Out size={13} />
                  </button>
                )}
                {t.command === "press c" && actions.reopen && (
                  <button className="btn primary" onClick={actions.reopen}>
                    Go there
                  </button>
                )}
                {!t.command && !t.url && waiting && i === 0 && (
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
