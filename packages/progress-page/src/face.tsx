// Who is on screen. A simulated user is a person with a name and a manner, so each gets a drawn portrait: the name
// picks the person (the same face every time they appear), the behaviour they play picks the expression. Portraits
// are Open Peeps (Pablo Stanley, CC0) through DiceBear, drawn in the page with no network. The user's agent is a robot
// by the same illustrator.
import { createAvatar } from "@dicebear/core";
import * as bottts from "@dicebear/bottts";
import * as openPeeps from "@dicebear/open-peeps";
import type { Mood, Person } from "./view.ts";

type Expression = NonNullable<NonNullable<Parameters<typeof createAvatar<openPeeps.Options>>[1]>["face"]>[number];
const EXPRESSION: Record<Mood, Expression> = { calm: "smile", curt: "serious", anxious: "concernedFear", pushy: "driven", plain: "calm" };
const TILE = "e4e4e4";
const portraits = new Map<string, string>();

function portrait(name: string, mood: Mood): string {
  const key = `${name}|${mood}`;
  if (!portraits.has(key)) portraits.set(key, createAvatar(openPeeps, { seed: name, face: [EXPRESSION[mood]], maskProbability: 0, backgroundColor: [TILE] }).toDataUri());
  return portraits.get(key)!;
}

export function Face({ person, size = 30 }: { person: Pick<Person, "mood" | "name">; size?: number }) {
  return <img className="face" width={size} height={size} src={portrait(person.name, person.mood)} alt={person.name} />;
}

/** The user's agent: one robot (Bottts, Pablo Stanley), the same every time, so it never reads as one of the people. */
const ROBOT = createAvatar(bottts, {
  seed: "agent",
  baseColor: ["1e88e5"],
  face: ["square01"],
  eyes: ["eva"],
  mouth: ["smile02"],
  top: ["antenna"],
  sides: ["square"],
  textureProbability: 0,
  mouthProbability: 100,
  sidesProbability: 100,
  topProbability: 100,
  backgroundColor: [TILE],
}).toDataUri();

export function AgentFace({ size = 30 }: { size?: number }) {
  return <img className="face" width={size} height={size} src={ROBOT} alt="Your agent" />;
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
