// The studio's line icons: one stroke weight, drawn on a 16 grid.
import type { ReactNode } from "react";

const Svg = ({ children, size = 16 }: { children: ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
type P = { size?: number };

export const Check = (p: P) => <Svg {...p}><path d="m3.5 8.5 3 3 6-7" /></Svg>;
export const Cross = (p: P) => <Svg {...p}><path d="m4 4 8 8M12 4l-8 8" /></Svg>;
export const Chevron = (p: P) => <Svg {...p}><path d="m6 3.5 4.5 4.5L6 12.5" /></Svg>;
export const Back = (p: P) => <Svg {...p}><path d="M9.5 3.5 5 8l4.5 4.5" /></Svg>;
export const Up = (p: P) => <Svg {...p}><path d="M8 12.5v-9M4 7.5l4-4 4 4" /></Svg>;
export const Out = (p: P) => <Svg {...p}><path d="M6 3.5h6.5V10M12.5 3.5 4 12" /></Svg>;
export const Copy = (p: P) => <Svg {...p}><rect x="5.5" y="5.5" width="8" height="8" rx="1.8" /><path d="M10.5 5.5v-1a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v4a2 2 0 0 0 2 2h1" /></Svg>;
export const Plus = (p: P) => <Svg {...p}><path d="M8 3.5v9M3.5 8h9" /></Svg>;
export const Folder = (p: P) => <Svg {...p}><path d="M2.5 5a1.5 1.5 0 0 1 1.5-1.5h2.3l1.4 1.6H12A1.5 1.5 0 0 1 13.5 6.6V11A1.5 1.5 0 0 1 12 12.5H4A1.5 1.5 0 0 1 2.5 11z" /></Svg>;
export const Laptop = (p: P) => <Svg {...p}><rect x="3.5" y="3.5" width="9" height="6.5" rx="1.2" /><path d="M2 12.5h12" /></Svg>;
export const Cloud = (p: P) => <Svg {...p}><path d="M4.8 12.5a2.8 2.8 0 0 1-.4-5.6 3.8 3.8 0 0 1 7.3.9 2.4 2.4 0 0 1-.4 4.7z" /></Svg>;
export const Lock = (p: P) => <Svg {...p}><rect x="3.5" y="7" width="9" height="6.5" rx="1.6" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" /></Svg>;
export const Branch = (p: P) => <Svg {...p}><circle cx="4.5" cy="3.5" r="1.6" /><circle cx="4.5" cy="12.5" r="1.6" /><circle cx="11.5" cy="5.5" r="1.6" /><path d="M4.5 5.1v5.8M11.5 7.1c0 2.4-3 2-7 3.4" /></Svg>;
export const Doc = (p: P) => <Svg {...p}><path d="M4.5 2.5h4.8l2.7 2.8v7.2a1 1 0 0 1-1 1h-6.5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z" /><path d="M6 8h4M6 10.5h3" /></Svg>;
export const Play = (p: P) => <Svg {...p}><path d="M5 3.3v9.4l7.6-4.7z" fill="currentColor" stroke="none" /></Svg>;
export const Pause = (p: P) => <Svg {...p}><path d="M5.5 3.5v9M10.5 3.5v9" strokeWidth="2.2" /></Svg>;
export const Screen = (p: P) => <Svg {...p}><rect x="2.5" y="3" width="11" height="8" rx="1.5" /><path d="M6 13.5h4" /></Svg>;
export const Prompt = (p: P) => <Svg {...p}><path d="m4 5.5 2.5 2.5L4 10.5M8.5 10.5H12" /></Svg>;
export const Talk = (p: P) => <Svg {...p}><path d="M3 4.5A1.5 1.5 0 0 1 4.5 3h7A1.5 1.5 0 0 1 13 4.5v5a1.5 1.5 0 0 1-1.5 1.5H7l-3 2.5V11A1.5 1.5 0 0 1 3 9.5z" /></Svg>;
export const Moon = (p: P) => <Svg {...p}><path d="M12.5 9.6A5 5 0 0 1 6.4 3.5a5 5 0 1 0 6.1 6.1z" /></Svg>;
export const Wrench = (p: P) => <Svg {...p}><path d="M10.2 2.8a3 3 0 0 0-3.7 3.9L3 10.2a1.3 1.3 0 0 0 1.8 1.8l3.5-3.5a3 3 0 0 0 3.9-3.7L10.4 6.6 9.4 5.6z" /></Svg>;

/** Claude Code's mark, as the watch page draws it: the clay asterisk. */
export const ClaudeMark = ({ size = 16 }: P) => (
  <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
    <g stroke="var(--clay)" strokeWidth="1.9" strokeLinecap="round">
      <path d="M8 2v12M2.8 5l10.4 6M13.2 5 2.8 11" />
    </g>
  </svg>
);
