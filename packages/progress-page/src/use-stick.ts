// A stream that stays at its newest line, the way a terminal does, until the reader scrolls up to look at something.
import { useLayoutEffect, useRef } from "react";

export function useStick<T extends HTMLElement>(dep: unknown) {
  const ref = useRef<T>(null);
  const stuck = useRef(true);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && stuck.current) el.scrollTop = el.scrollHeight;
  }, [dep]);
  const onScroll = () => {
    const el = ref.current;
    if (el) stuck.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
  };
  /** For content that grows without `dep` changing (a message typing itself in): stay at the newest line. */
  const nudge = () => {
    const el = ref.current;
    if (el && stuck.current) el.scrollTop = el.scrollHeight;
  };
  return { ref, onScroll, nudge };
}
