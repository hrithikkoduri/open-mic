import { useState } from "react";

const SHOWN_MS = 4000;

/** Copies a text, and says so for a moment. */
export function useCopied(text: string): [boolean, () => void] {
  const [copied, setCopied] = useState(false);
  return [
    copied,
    () => {
      void navigator.clipboard?.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), SHOWN_MS);
    },
  ];
}
