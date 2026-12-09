// Who is on screen. A simulated user is a person with a name and a manner, so each gets a face whose expression is
// the behaviour they play. The user's agent and the marks sit beside them in the same style.
import type { Mood, Person } from "./view.ts";

const FEATURES: Record<Mood, React.ReactNode> = {
  calm: (
    <>
      <circle cx="11.5" cy="14" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="20.5" cy="14" r="1.5" fill="currentColor" stroke="none" />
      <path d="M11.5 19.6 Q16 23 20.5 19.6" />
    </>
  ),
  curt: (
    <>
      <path d="M8.6 9.9 13.4 11.7M23.4 9.9 18.6 11.7" />
      <path d="M9.9 14.6h3.4M18.7 14.6h3.4" />
      <path d="M12.2 21h7.6" />
    </>
  ),
  anxious: (
    <>
      <path d="M8.8 11.2 13 9.4M23.2 11.2 19 9.4" />
      <circle cx="11.5" cy="15" r="2" />
      <circle cx="20.5" cy="15" r="2" />
      <path d="M11.6 21.6q1.5-1.7 3 0t3 0 2.8 0" />
      <path d="M25.6 5.6c1 1.4 1.4 2.1 1.4 2.8a1.4 1.4 0 0 1-2.8 0c0-.7.4-1.4 1.4-2.8z" fill="currentColor" stroke="none" opacity=".7" />
    </>
  ),
  pushy: (
    <>
      <path d="M8.8 11h4.6M18.6 9.8Q21 7.6 23.4 9.4" />
      <circle cx="11.5" cy="14.4" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="20.5" cy="14" r="1.5" fill="currentColor" stroke="none" />
      <path d="M11.8 20.4Q17 22.8 21 18.8" />
    </>
  ),
  plain: (
    <>
      <circle cx="11.5" cy="14" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="20.5" cy="14" r="1.5" fill="currentColor" stroke="none" />
      <path d="M12.4 20.6h7.2" />
    </>
  ),
};

export function Face({ person, size = 28 }: { person: Pick<Person, "mood" | "name">; size?: number }) {
  return (
    <svg className="face" width={size} height={size} viewBox="0 0 32 32" role="img" aria-label={person.name} style={{ color: "#d6d6d6" }}>
      <rect x="1" y="1" width="30" height="30" rx="9" fill="#232323" stroke="#3d3d3d" />
      <g fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        {FEATURES[person.mood]}
      </g>
    </svg>
  );
}

/** The user's agent: square eyes and a straight mouth, so it never reads as one of the people. */
export function AgentFace({ size = 28 }: { size?: number }) {
  return (
    <svg className="face" width={size} height={size} viewBox="0 0 32 32" role="img" aria-label="Your agent">
      <rect x="1" y="1" width="30" height="30" rx="9" fill="none" stroke="#4a4a4a" />
      <rect x="9.6" y="11.4" width="4" height="4" rx="1" fill="#d6d6d6" />
      <rect x="18.4" y="11.4" width="4" height="4" rx="1" fill="#d6d6d6" />
      <path d="M11.6 20.6h8.8" stroke="#d6d6d6" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

/** Agent Playground's mark: a rhombus, violet and amber. */
export function Mark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
      <path d="M10 .8.8 10 10 19.2z" fill="var(--brand-1)" />
      <path d="M10 .8 19.2 10 10 19.2z" fill="var(--brand-2)" />
      <path d="M10 6.4 6.4 10 10 13.6 13.6 10z" fill="var(--bg)" />
    </svg>
  );
}

const svg = { width: 14, height: 14, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
export const Check = () => (
  <svg {...svg}>
    <path d="m3.5 8.5 3 3 6-7" />
  </svg>
);
export const Cross = () => (
  <svg {...svg}>
    <path d="m4 4 8 8M12 4l-8 8" />
  </svg>
);
export const Play = () => (
  <svg {...svg} fill="currentColor" stroke="none">
    <path d="M4.5 2.8v10.4a.6.6 0 0 0 .9.5l8.4-5.2a.6.6 0 0 0 0-1L5.4 2.3a.6.6 0 0 0-.9.5z" />
  </svg>
);
export const Pause = () => (
  <svg {...svg} fill="currentColor" stroke="none">
    <rect x="3.5" y="2.5" width="3.2" height="11" rx=".8" />
    <rect x="9.3" y="2.5" width="3.2" height="11" rx=".8" />
  </svg>
);
export const Lock = () => (
  <svg {...svg}>
    <rect x="3.5" y="7" width="9" height="6.5" rx="1.6" />
    <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
  </svg>
);
export const Out = () => (
  <svg {...svg}>
    <path d="M6 3.5h6.5V10M12.5 3.5 4 12" />
  </svg>
);
export const Branch = () => (
  <svg {...svg}>
    <circle cx="4.5" cy="3.5" r="1.6" />
    <circle cx="4.5" cy="12.5" r="1.6" />
    <circle cx="11.5" cy="5.5" r="1.6" />
    <path d="M4.5 5.1v5.8M11.5 7.1c0 2.4-3 2-7 3.4" />
  </svg>
);
export const Chevron = () => (
  <svg {...svg}>
    <path d="m6 3.5 4.5 4.5L6 12.5" />
  </svg>
);
