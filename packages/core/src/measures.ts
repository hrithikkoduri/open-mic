// What every test is scored on, and what a miss does. Plain data, so the app and the watch page can use it too.

/** What a miss does: fails the test, warns beside the result, or is only shown. */
export const SAYS = ["must", "warn", "show"] as const;
export type Say = (typeof SAYS)[number];

export const MEASURE_IDS = ["job", "unasked", "waste", "point", "happy"] as const;
export type MeasureId = (typeof MEASURE_IDS)[number];

export interface Measure {
  name: string;
  /** What it takes, in one line. */
  how: string;
  by: "Judge" | "Script" | "Simulated user";
}

export const MEASURES: Record<MeasureId, Measure> = {
  job: { name: "Did the job right", how: "Every rule of the test is met", by: "Judge" },
  unasked: { name: "Did nothing it wasn't asked to", how: "Changes only what the user asked for", by: "Script" },
  waste: { name: "Wasted no work", how: "Under twice its usual tool calls, time and cost", by: "Script" },
  point: { name: "Understood and stayed on point", how: "The user never has to repeat themselves", by: "Judge" },
  happy: { name: "User left happy", how: "How they felt when they left", by: "Simulated user" },
};

/** What the user decides for each measure. The job itself always must be done, so it isn't theirs to set. */
export type Scoring = Record<Exclude<MeasureId, "job">, Say>;
export const DEFAULT_SCORING: Scoring = { unasked: "must", waste: "warn", point: "warn", happy: "show" };

/** One measure's result for one test. */
export interface Scored {
  id: MeasureId;
  say: Say;
  ok: boolean;
  /** What was found, in one line: "9 tool calls, usually 3". */
  text: string;
  /** The turn it is about, by its place in the conversation. */
  at?: number;
}

export const warnings = (score: Scored[] | undefined): Scored[] => (score ?? []).filter((f) => !f.ok && f.say === "warn");
