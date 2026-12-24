// The coding agent running in this window: its command in a real terminal (term.ts) for as long as the screen is open.
import { useEffect, useRef, useState, type RefObject } from "react";
import type { Opened } from "./sessions.ts";
import { Term } from "./term.ts";

export interface RunningAgent {
  /** Where the terminal draws itself. */
  slot: RefObject<HTMLDivElement | null>;
  /** It waits at something only its terminal can answer. */
  needed: boolean;
  /** What ran here has ended. */
  ended: boolean;
  send(text: string): void;
}

export function useTerm(opened: Opened | undefined, repo: string): RunningAgent {
  const term = useRef<Term>(undefined);
  const slot = useRef<HTMLDivElement>(null);
  const [needed, setNeeded] = useState(false);
  const [ended, setEnded] = useState(false);
  useEffect(() => {
    if (!opened || !slot.current) return;
    const t = new Term(slot.current);
    term.current = t;
    t.onWaiting = setNeeded;
    t.onEnd = () => setEnded(true);
    setEnded(false);
    void t.start(opened.left, repo);
    return () => {
      t.close();
      term.current = undefined;
      setNeeded(false);
    };
  }, [opened, repo]);
  return { slot, needed, ended, send: (text) => term.current?.send(text) };
}
