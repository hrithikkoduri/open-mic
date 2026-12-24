// Who is on screen. A simulated user is a person with a name and a manner, so each gets a drawn portrait; the user's
// agent is a little robot. Both are DiceBear styles (Lorelei by Lisa Wischofsky and Voxel Bot by DiceBear, CC0), drawn
// in the page with no network, on the soft round grounds Sailor uses for the same sets.
import { Avatar, Style } from "@dicebear/core";
import loreleiStyle from "@dicebear/styles/lorelei.json";
import voxelBotStyle from "@dicebear/styles/voxel-bot.json";
import type { Mood, Person } from "./view.ts";

const lorelei = new Style(loreleiStyle as ConstructorParameters<typeof Style>[0]);
const voxelBot = new Style(voxelBotStyle as ConstructorParameters<typeof Style>[0]);

const GROUNDS = ["d3e6ea", "ecdcae", "e8b7a8", "cfe0de", "dcd0e8", "f2d2b6", "c9e4d2", "bcd6ec"];
const HAIR = ["1d3540", "8a3b22", "5b3b26", "22303a", "b5652a", "3b2a20", "c9a473", "2a2522"];
const SKIN = ["f3cfa9", "e0aa7a", "b97a4f", "7a4a2c", "f6dcc2", "d9a06b"];
/** The behaviour shows in the mouth: easy-going people smile, the others don't. */
const MOUTH: Record<Mood, string> = { calm: "happy03", pushy: "happy09", plain: "happy01", curt: "sad03", anxious: "sad06" };

const pick = (list: string[], name: string, salt: number) => {
  let h = salt;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return [list[h % list.length]];
};
const portraits = new Map<string, string>();
function portrait(name: string, mood: Mood): string {
  const key = `${name}|${mood}`;
  if (!portraits.has(key))
    portraits.set(
      key,
      new Avatar(lorelei, { seed: name, backgroundColor: pick(GROUNDS, name, 7), hairColor: pick(HAIR, name, 11), skinColor: pick(SKIN, name, 13), mouthVariant: [MOUTH[mood]] }).toDataUri(),
    );
  return portraits.get(key)!;
}

export function Face({ person, size = 30 }: { person: Pick<Person, "mood" | "name">; size?: number }) {
  return <img className="face" width={size} height={size} src={portrait(person.name, person.mood)} alt={person.name} />;
}

/**
 * The user's agent: a voxel robot, always the same one for the same name, so an agent is known by its face. Without a
 * name (an older run), the one Open Mic draws everywhere. `awake`: it moves, slowly, because it is being tested now.
 */
const BODY = ["44707f", "9a5b45", "5f7347", "6b6296", "a4783a", "7c4f63", "3f7a68", "55698f"];
const ACCENT = ["f2b45c", "f6d8a8", "ffd166", "e9e3d0"];
/** A choice from a list by the name, spread out so that names a letter apart don't end up twins. */
function choose(list: string[], name: string, salt: number): string[] {
  let h = 2166136261 ^ salt;
  for (const c of name) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return [list[((h ^ (h >>> 16)) >>> 0) % list.length]];
}
const robots = new Map<string, string>();
function robot(name: string | undefined, awake: boolean): string {
  const key = `${name ?? ""}|${awake}`;
  if (!robots.has(key))
    robots.set(
      key,
      new Avatar(voxelBot, {
        seed: name ?? "open-mic",
        backgroundColor: name ? choose(GROUNDS, name, 5) : ["d3e6ea"],
        bodyColor: name ? choose(BODY, name, 3) : ["44707f"],
        accentColor: name ? choose(ACCENT, name, 17) : ["f2b45c"],
        eyesVariant: name ? choose(["round", "square", "visor", "happy", "cyclops"], name, 19) : ["round"],
        mouthVariant: name ? choose(["grill", "speaker", "smile", "line"], name, 23) : ["grill"],
        topVariant: name ? choose(["antenna", "twin", "dish", "fin", "lightbar", "studs"], name, 29) : ["antenna"],
        chestVariant: name ? choose(["buttons", "vents", "screen", "dial", "slot"], name, 31) : ["buttons"],
        animationVariant: [awake ? "slow" : "none"],
        topProbability: 100,
        chestProbability: 100,
      }).toDataUri(),
    );
  return robots.get(key)!;
}

export function AgentFace({ size = 30, name, awake = false }: { size?: number; name?: string; awake?: boolean }) {
  return <img className="face" width={size} height={size} src={robot(name, awake)} alt={name ?? "Your agent"} />;
}

/**
 * Open Mic's mark: a microphone on a dark tile. A rounded head with three grille slits cut in from the right, held in
 * a cradle on a stand, and the red light that says the mic is on.
 */
export function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 22 22" aria-hidden="true">
      <rect x=".25" y=".25" width="21.5" height="21.5" rx="4.5" fill="var(--brand-bg)" stroke="var(--line-2)" strokeWidth=".5" />
      <rect x="7.6" y="2.8" width="6.8" height="10" rx="3.4" fill="var(--brand-1)" />
      <path d="M11.4 5.6h3M11.4 7.6h3M11.4 9.6h3" stroke="var(--brand-bg)" strokeWidth=".8" strokeLinecap="round" />
      <path d="M5.2 10.4a5.8 5.8 0 0 0 11.6 0M11 16.2v2.4M8.2 18.8h5.6" fill="none" stroke="var(--brand-2)" strokeWidth="1.3" strokeLinecap="round" />
      <circle cx="17.6" cy="4.4" r="1.5" fill="var(--brand-live)" />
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
