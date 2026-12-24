// A panel over the right of the page, for what is there when you want it. Escape, or a click beside it, closes it.
import { useEffect, type ReactNode } from "react";
import { Cross } from "./face.tsx";

/** `held`: something is open on top of it, which Escape closes first. */
export function Drawer({ title, held, onClose, children }: { title: string; held: boolean; onClose(): void; children: ReactNode }) {
  useEffect(() => {
    if (held) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [held, onClose]);
  return (
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <section className="drawer side" role="dialog" aria-label={title}>
        <header className="side-head">
          <b>{title}</b>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <Cross />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}
