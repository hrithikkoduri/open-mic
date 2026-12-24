// The window's bar: the mark, where you are, and what the session is doing. The whole bar drags the window.
import type { ReactNode } from "react";
import { wordmark } from "@watch/brand.ts";

export function TopBar({ children, right }: { children?: ReactNode; right?: ReactNode }) {
  return (
    <header className="topbar" data-tauri-drag-region>
      <span className="wordmark" data-tauri-drag-region dangerouslySetInnerHTML={{ __html: wordmark(2) }} />
      <div className="crumbs">{children}</div>
      <div className="topbar-right">{right}</div>
    </header>
  );
}
