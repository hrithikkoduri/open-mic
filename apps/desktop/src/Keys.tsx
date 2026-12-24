// Your keys, in one place: what each is for, where it is kept, and removing it. A value never shows: the one on this Mac
// stays in its file, and Runta doesn't give the others back. Before anything goes, it says which sessions need it.
import { useCallback, useEffect, useState } from "react";
import { Check, Key, Out } from "./icons.tsx";
import { listKeys, openInBrowser, removeKeys, type KeptKey } from "./live.ts";
import { GithubLogo, RuntaLogo } from "./logos.tsx";

const where = (k: KeptKey) => (k.from_shell ? "In your shell, as RUNTA_TOKEN" : k.here && k.runta ? "On this Mac and on Runta" : k.here ? "On this Mac" : "On Runta");
const shortUrl = (url: string) => url.replace(/^https?:\/\//, "").split("/")[0];
const list = (names: string[]) => (names.length < 3 ? names.join(" and ") : `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`);

/** What goes wrong without these keys, in one line. */
function cost(keys: KeptKey[]): string {
  const sessions = [...new Set(keys.flatMap((k) => k.used_by))];
  if (sessions.length) return `${list(sessions)} can't continue without ${keys.length === 1 ? "it" : "them"}.`;
  if (keys.length === 1 && keys[0].id === "ssh") return "Open Mic makes a new one when it needs it.";
  return `Open Mic asks again when a test needs ${keys.length === 1 ? "it" : "them"}.`;
}

function Row({
  k,
  gone,
  busy,
  asking,
  failed,
  onAsk,
  onKeep,
  onRemove,
}: {
  k: KeptKey;
  gone: boolean;
  busy: boolean;
  asking: boolean;
  failed?: string;
  onAsk(): void;
  onKeep(): void;
  onRemove(): void;
}) {
  return (
    <li className={gone ? "gone" : undefined}>
      <span className="key-mark">{k.id === "runta" ? <RuntaLogo size={18} /> : k.id === "github" ? <GithubLogo size={17} /> : <Key size={16} />}</span>
      <div className="key-what">
        <b>{k.name}</b>
        {gone ? (
          <em>
            Removed.{" "}
            {k.page && (
              <>
                To cancel the key itself, go to{" "}
                <button className="link" onClick={() => openInBrowser(k.page!)}>
                  {shortUrl(k.page)} <Out size={11} />
                </button>
              </>
            )}
          </em>
        ) : (
          <em>
            {k.what} · {where(k)}
          </em>
        )}
        {asking && !gone && (
          <p>
            {cost([k])}
            {k.id === "runta" && " You'll be signed out, and the keys in your Runta account stay there."}
          </p>
        )}
        {failed && <p className="key-failed">{failed}</p>}
      </div>
      {gone ? (
        <Check size={14} />
      ) : asking ? (
        <div className="key-ask">
          <button className="btn" onClick={onKeep} disabled={busy}>
            Keep
          </button>
          <button className="btn danger" onClick={onRemove} disabled={busy}>
            {busy ? <i className="spin" /> : "Remove"}
          </button>
        </div>
      ) : (
        !k.from_shell && (
          <button className="btn" onClick={onAsk} disabled={busy}>
            Remove
          </button>
        )
      )}
    </li>
  );
}

export function KeysSheet({ onClose }: { onClose(): void }) {
  const [keys, setKeys] = useState<KeptKey[]>();
  const [problem, setProblem] = useState<string>();
  /** What the person is being asked about: one key, or all of them. */
  const [asking, setAsking] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState<string[]>([]);
  const [failed, setFailed] = useState<Record<string, string>>({});
  /** Runta's own key is gone: the others kept there can't be reached from here any more. */
  const [signedOut, setSignedOut] = useState(false);
  useEffect(() => {
    let left = false;
    listKeys().then(
      (got) => !left && (setKeys(got.keys), setProblem(got.problem)),
      (err: Error) => !left && (setKeys([]), setProblem(err.message)),
    );
    return () => {
      left = true;
    };
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && !busy && (asking ? setAsking(undefined) : onClose());
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [busy, asking, onClose]);

  const remove = useCallback(async (ids: string[]) => {
    setBusy(true);
    setFailed({});
    try {
      const did = await removeKeys(ids);
      setGone((g) => [...g, ...did.removed]);
      setFailed(did.failed);
      if (did.removed.includes("runta")) setSignedOut(true);
    } catch (err) {
      setProblem((err as Error).message);
    }
    setBusy(false);
    setAsking(undefined);
  }, []);

  const shown = keys?.filter((k) => !signedOut || k.here || gone.includes(k.id));
  const left = (shown ?? []).filter((k) => !gone.includes(k.id) && !k.from_shell);
  return (
    <div className="sheet-back" onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="sheet keys" role="dialog" aria-modal="true" aria-label="Your keys">
        <header>
          <h2>Your keys</h2>
        </header>
        {!shown ? (
          <p className="sheet-note">
            <i className="spin" /> Looking on this Mac and in your Runta account…
          </p>
        ) : shown.length ? (
          <ul className="key-rows">
            {shown.map((k) => (
              <Row
                key={k.id}
                k={k}
                gone={gone.includes(k.id)}
                busy={busy}
                asking={asking === k.id}
                failed={failed[k.id]}
                onAsk={() => setAsking(k.id)}
                onKeep={() => setAsking(undefined)}
                onRemove={() => void remove([k.id])}
              />
            ))}
          </ul>
        ) : (
          !problem && <p className="sheet-note">None yet. Open Mic asks for a key when a test needs it.</p>
        )}
        {shown && shown.length < keys!.length && <p className="sheet-note">Sign in to Runta again to see the keys still kept there.</p>}
        {problem && <p className="sheet-problem">{problem}</p>}
        <footer>
          {asking === "all" ? (
            <>
              <p>{cost(left)}</p>
              <button className="btn" onClick={() => setAsking(undefined)} disabled={busy}>
                Keep them
              </button>
              <button className="btn danger" onClick={() => void remove(left.map((k) => k.id))} disabled={busy}>
                {busy ? (
                  <>
                    <i className="spin" /> Removing…
                  </>
                ) : (
                  `Remove all ${left.length}`
                )}
              </button>
            </>
          ) : (
            <>
              {left.length > 1 && (
                <button className="btn danger key-all" onClick={() => setAsking("all")} disabled={busy}>
                  Remove all
                </button>
              )}
              <button className="btn primary" onClick={onClose} disabled={busy}>
                Done
              </button>
            </>
          )}
        </footer>
      </div>
    </div>
  );
}
