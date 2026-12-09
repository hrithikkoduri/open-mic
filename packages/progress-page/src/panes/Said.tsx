// What someone said, as it is written. The bubble has its final width from the first word, and the text comes in whole
// words at a steady pace: a word is never drawn in one place and then moved to another, which is what makes typed-in
// text look as if it shakes.
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { Markdown } from "../md.tsx";
import { closeMarks, wordStops } from "../view.ts";

/** Part of a message, laid out at the width the whole message will have: an unseen copy of all of it sets the width. */
export function Typed({ text, shown, markdown }: { text: string; shown: string; markdown?: boolean }) {
  if (shown === text) return markdown ? <Markdown text={text} /> : <>{text}</>;
  return (
    <>
      <div className="said-ghost" aria-hidden="true">
        {markdown ? <Markdown text={text} /> : text}
      </div>
      {markdown ? <Markdown text={shown} /> : shown}
    </>
  );
}

/**
 * A message on a live page. One that arrives while you watch writes itself in, then says it is done so the next thing
 * can appear; one that was already there is just there.
 */
export function SaidText(props: { text: string; arriving: boolean; markdown?: boolean; msPerWord: number; maxMs: number; onGrow(): void; onDone(): void }) {
  const { text, arriving } = props;
  const stops = useMemo(() => wordStops(text), [text]);
  const [words, setWords] = useState(arriving ? 0 : Number.POSITIVE_INFINITY);
  useEffect(() => {
    if (!arriving) return;
    const total = Math.max(1, Math.min(props.maxMs, stops.length * props.msPerWord));
    const start = performance.now();
    // A timer, not animation frames: frames stop while the tab is in the background, and the conversation would wait.
    const id = setInterval(() => {
      const n = Math.ceil((stops.length * (performance.now() - start)) / total);
      if (n < stops.length) return setWords(n);
      clearInterval(id);
      setWords(Number.POSITIVE_INFINITY);
      props.onDone();
    }, 30);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- started once, when the message arrives
  }, []);
  // Keep the newest line in view as the message grows, before the browser paints it.
  useLayoutEffect(() => {
    if (arriving) props.onGrow();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when another word has appeared
  }, [words]);
  const shown = words >= stops.length ? text : closeMarks(text.slice(0, stops[words - 1] ?? 0));
  return <Typed text={text} shown={shown} markdown={props.markdown} />;
}
