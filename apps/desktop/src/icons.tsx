// The studio's line icons: one stroke weight, drawn on a 16 grid.
import type { ReactNode } from "react";

const Svg = ({ children, size = 16 }: { children: ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
type P = { size?: number };

export const Check = (p: P) => (
  <Svg {...p}>
    <path d="m3.5 8.5 3 3 6-7" />
  </Svg>
);
export const Cross = (p: P) => (
  <Svg {...p}>
    <path d="m4 4 8 8M12 4l-8 8" />
  </Svg>
);
export const Chevron = (p: P) => (
  <Svg {...p}>
    <path d="m6 3.5 4.5 4.5L6 12.5" />
  </Svg>
);
export const Back = (p: P) => (
  <Svg {...p}>
    <path d="M9.5 3.5 5 8l4.5 4.5" />
  </Svg>
);
export const Up = (p: P) => (
  <Svg {...p}>
    <path d="M8 12.5v-9M4 7.5l4-4 4 4" />
  </Svg>
);
export const Out = (p: P) => (
  <Svg {...p}>
    <path d="M6 3.5h6.5V10M12.5 3.5 4 12" />
  </Svg>
);
export const Copy = (p: P) => (
  <Svg {...p}>
    <rect x="5.5" y="5.5" width="8" height="8" rx="1.8" />
    <path d="M10.5 5.5v-1a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v4a2 2 0 0 0 2 2h1" />
  </Svg>
);
export const Plus = (p: P) => (
  <Svg {...p}>
    <path d="M8 3.5v9M3.5 8h9" />
  </Svg>
);
export const Folder = (p: P) => (
  <Svg {...p}>
    <path d="M2.5 5a1.5 1.5 0 0 1 1.5-1.5h2.3l1.4 1.6H12A1.5 1.5 0 0 1 13.5 6.6V11A1.5 1.5 0 0 1 12 12.5H4A1.5 1.5 0 0 1 2.5 11z" />
  </Svg>
);
export const Laptop = (p: P) => (
  <Svg {...p}>
    <rect x="3.5" y="3.5" width="9" height="6.5" rx="1.2" />
    <path d="M2 12.5h12" />
  </Svg>
);
export const Cloud = (p: P) => (
  <Svg {...p}>
    <path d="M4.8 12.5a2.8 2.8 0 0 1-.4-5.6 3.8 3.8 0 0 1 7.3.9 2.4 2.4 0 0 1-.4 4.7z" />
  </Svg>
);
export const Lock = (p: P) => (
  <Svg {...p}>
    <rect x="3.5" y="7" width="9" height="6.5" rx="1.6" />
    <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
  </Svg>
);
export const Key = (p: P) => (
  <Svg {...p}>
    <circle cx="5.2" cy="10.8" r="2.9" />
    <path d="M7.3 8.7 13 3M10.8 5.2l2 2" />
  </Svg>
);
export const Branch = (p: P) => (
  <Svg {...p}>
    <circle cx="4.5" cy="3.5" r="1.6" />
    <circle cx="4.5" cy="12.5" r="1.6" />
    <circle cx="11.5" cy="5.5" r="1.6" />
    <path d="M4.5 5.1v5.8M11.5 7.1c0 2.4-3 2-7 3.4" />
  </Svg>
);
export const Doc = (p: P) => (
  <Svg {...p}>
    <path d="M4.5 2.5h4.8l2.7 2.8v7.2a1 1 0 0 1-1 1h-6.5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z" />
    <path d="M6 8h4M6 10.5h3" />
  </Svg>
);
export const Play = (p: P) => (
  <Svg {...p}>
    <path d="M5 3.3v9.4l7.6-4.7z" fill="currentColor" stroke="none" />
  </Svg>
);
export const Pause = (p: P) => (
  <Svg {...p}>
    <path d="M5.5 3.5v9M10.5 3.5v9" strokeWidth="2.2" />
  </Svg>
);
export const Screen = (p: P) => (
  <Svg {...p}>
    <rect x="2.5" y="3" width="11" height="8" rx="1.5" />
    <path d="M6 13.5h4" />
  </Svg>
);
export const Prompt = (p: P) => (
  <Svg {...p}>
    <path d="m4 5.5 2.5 2.5L4 10.5M8.5 10.5H12" />
  </Svg>
);
export const Talk = (p: P) => (
  <Svg {...p}>
    <path d="M3 4.5A1.5 1.5 0 0 1 4.5 3h7A1.5 1.5 0 0 1 13 4.5v5a1.5 1.5 0 0 1-1.5 1.5H7l-3 2.5V11A1.5 1.5 0 0 1 3 9.5z" />
  </Svg>
);
export const Reload = (p: P) => (
  <Svg {...p}>
    <path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.5v2.4h-2.4" />
  </Svg>
);
export const Moon = (p: P) => (
  <Svg {...p}>
    <path d="M12.5 9.6A5 5 0 0 1 6.4 3.5a5 5 0 1 0 6.1 6.1z" />
  </Svg>
);
export const Wrench = (p: P) => (
  <Svg {...p}>
    <path d="M10.2 2.8a3 3 0 0 0-3.7 3.9L3 10.2a1.3 1.3 0 0 0 1.8 1.8l3.5-3.5a3 3 0 0 0 3.9-3.7L10.4 6.6 9.4 5.6z" />
  </Svg>
);
export const Trash = (p: P) => (
  <Svg {...p}>
    <path d="M3 4.5h10M6.5 4.5v-1a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1v1M4.5 4.5l.6 7.6a1.5 1.5 0 0 0 1.5 1.4h2.8a1.5 1.5 0 0 0 1.5-1.4l.6-7.6" />
  </Svg>
);
export const Down = (p: P) => (
  <Svg {...p}>
    <path d="M8 3.5v9M4 8.5l4 4 4-4" />
  </Svg>
);
export const Warn = (p: P) => (
  <Svg {...p}>
    <path d="M8 2.8 14 13H2z" />
    <path d="M8 6.8v2.8M8 11.3v.1" />
  </Svg>
);
export const Minus = (p: P) => (
  <Svg {...p}>
    <path d="M4 8h8" />
  </Svg>
);
export const Door = (p: P) => (
  <Svg {...p}>
    <path d="M9.5 13.5H4.5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h5M7 8h6.5M11 5.5 13.5 8 11 10.5" />
  </Svg>
);
export const Flag = (p: P) => (
  <Svg {...p}>
    <path d="M4 14V2.5M4 3h7.5l-1.6 2.6L11.5 8.2H4" />
  </Svg>
);
export const Power = (p: P) => (
  <Svg {...p}>
    <path d="M8 2.5v5M4.7 4.6a4.8 4.8 0 1 0 6.6 0" />
  </Svg>
);
export const Arrow = (p: P) => (
  <Svg {...p}>
    <path d="M3 8h10M9.5 4.5 13 8l-3.5 3.5" />
  </Svg>
);
/** A goal. */
export const Aim = (p: P) => (
  <Svg {...p}>
    <circle cx="8" cy="8" r="5.5" />
    <circle cx="8" cy="8" r="2" />
  </Svg>
);
export const People = (p: P) => (
  <Svg {...p}>
    <circle cx="6" cy="5.5" r="2.3" />
    <path d="M2 13c.3-2.4 1.9-3.7 4-3.7s3.7 1.3 4 3.7M10.3 3.4a2.3 2.3 0 0 1 0 4.2M11.6 9.7c1.4.5 2.2 1.6 2.4 3.3" />
  </Svg>
);
/** An outside service. */
export const Plug = (p: P) => (
  <Svg {...p}>
    <path d="M5.5 2.5v3M10.5 2.5v3M4 5.5h8v2a4 4 0 0 1-8 0zM8 11.5v2.5" />
  </Svg>
);
/** The judge. */
export const Scale = (p: P) => (
  <Svg {...p}>
    <path d="M8 2.5v11M5 13.5h6M3 4.5h10M3 4.5 1.5 9h3zM13 4.5 11.5 9h3z" />
  </Svg>
);
