// Download PDF: one press, and the file is in Downloads, shown in Finder.
import { useState } from "react";
import { Check, Down } from "./icons.tsx";

export function SaveReport({ save }: { save(): Promise<string | undefined> }) {
  const [at, setAt] = useState<"idle" | "saving" | "saved">("idle");
  const [why, setWhy] = useState<string>();
  const go = async () => {
    setAt("saving");
    setWhy(undefined);
    const refused = await save();
    setWhy(refused);
    setAt(refused ? "idle" : "saved");
    if (!refused) setTimeout(() => setAt("idle"), 4000);
  };
  return (
    <span className="save-report">
      <button className="btn" onClick={go} disabled={at === "saving"}>
        {at === "saving" ? <i className="spin" /> : at === "saved" ? <Check /> : <Down />} {at === "saving" ? "Making the PDF…" : at === "saved" ? "Saved to Downloads" : "Download PDF"}
      </button>
      {why && <em>{why}</em>}
    </span>
  );
}
