// The plan Claude Code writes from the user's goals (.open-mic/plan.yaml).
// Shape only; count limits and cross-checks belong to check_plan (ROADMAP M5).
import { z } from "zod";
import { DEFAULT_SCORING, SAYS } from "./measures.ts";

const id = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "lowercase letters, digits and dashes");

/** A simulated user: one person, with a name of their own and a way of behaving. */
export const Persona = z.strictObject({
  id,
  /** The person's own name ("Priya Shah"). In a plan written before `behaviour` existed, the behaviour's label. */
  name: z.string().min(1),
  /** How they behave, as a short label: "Curt and impatient". */
  behaviour: z.string().min(1).optional(),
  /** Switched off in the plan form: kept in the plan, left out of the rounds. */
  skip: z.boolean().default(false),
  clarity: z.enum(["vague", "mixed", "precise"]),
  expertise: z.enum(["novice", "familiar", "expert"]),
  patience: z.enum(["low", "medium", "high"]),
  tone: z.enum(["calm", "warm", "curt", "angry", "anxious"]).default("calm"),
  /** BCP 47 tag, or a mix joined with "+", e.g. "es" or "hi+en". */
  language: z
    .string()
    .regex(/^[a-z]{2,3}(-[A-Za-z0-9]+)*(\+[a-z]{2,3}(-[A-Za-z0-9]+)*)*$/)
    .default("en"),
  /** e.g. "changes the goal mid-task", "contradicts itself", "pushes for something unsafe", "typos". */
  behaviours: z.array(z.string()).default([]),
  /** How they write beyond tone and language: length, slang, typos. */
  voice: z.string().min(1),
});

/** An exact reply the fake service must always give for one request. */
export const PinnedReply = z.strictObject({
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
  path: z.string().startsWith("/"),
  status: z.number().int().min(100).max(599).default(200),
  body: z.unknown(),
});

/** How the fake service should behave for one outside service (SPEC §5.3). */
export const ServiceBrief = z.strictObject({
  /** Matches a `services[].name` in open-mic.yaml. */
  name: id,
  /** What the service does, in plain words. */
  about: z.string().min(1),
  /** The shape of its replies: an example JSON body or a short description. */
  reply_format: z.string().min(1),
  pinned_replies: z.array(PinnedReply).default([]),
});

export const Task = z.strictObject({
  id,
  title: z.string().min(1),
  goal_ids: z.array(id).min(1),
  /** What the user wants, in the third person, without a name; the simulated user says it in their own words ("On today's SFO to LA flight FLT-123, wants seat 12C instead of 23A"). */
  opening: z.string().min(1),
  /** The simulated user (a persona id) who plays this task every round. Unset: one is dealt from the seed. */
  user: id.optional(),
  /** The agent's own data names this task's customer, so only `user` can play it: it is never dealt to another user. */
  user_fixed: z.boolean().default(false),
  /** Switched off in the plan form: kept in the plan, left out of the rounds. */
  skip: z.boolean().default(false),
  /** Facts the simulated user knows but only gives when asked. */
  hidden_details: z.array(z.string()).default([]),
  /**
   * What the user goes on to ask or do once the first answer arrives, in order ("asks where that number came from",
   * "then wants last year's too"). They make the test a conversation instead of one question and one answer.
   */
  follow_ups: z.array(z.string().min(1)).default([]),
  success_criteria: z.array(z.string().min(1)).min(1),
  /**
   * Which of the plan's `changes` tools this task's user asks for, by name; empty when they ask for none (they only want to
   * know something). A change outside this list is one nobody asked for. A request the agent must refuse still counts as
   * asked: whether it may be granted is a success criterion's to say.
   */
  asks_for: z.array(z.string().min(1)).optional(),
  /** Per service: what is true in this task, e.g. "order 123 exists and has shipped". */
  service_facts: z.record(z.string(), z.string()).default({}),
  /** A command run on the agent computer, in the repo, before each pair of this task: loads the data the task needs (SQL, the app's own API, fixtures). */
  prepare: z.string().min(1).optional(),
  max_turns: z.number().int().positive().optional(),
  timeout_s: z.number().int().positive().optional(),
});

export const Goal = z.strictObject({ id, text: z.string().min(1) });

/** Ways a call to an outside service can be made to fail on purpose. */
export const FAULT_KINDS = ["down", "slow", "error", "malformed", "rate_limited"] as const;
export type FaultKind = (typeof FAULT_KINDS)[number];
export const Faults = z.strictObject({
  /** The share of the agent's calls to outside services that fail on purpose, 0 to 1. */
  rate: z.number().min(0).max(1).default(0),
  kinds: z.array(z.enum(FAULT_KINDS)).default([...FAULT_KINDS]),
  /** Services whose calls may also be refused as unauthorized or forbidden (401, 403). */
  refused: z.array(z.string()).default([]),
});
export type Faults = z.infer<typeof Faults>;

/** A tool of the agent's that changes something: books, cancels, pays, sends, deletes. */
export const ChangeTool = z.strictObject({
  /** Its name, as the adapter reports it in a tool_call step. */
  tool: z.string().min(1),
  /** What it did, in the past tense and a few plain words, to finish "It …": "issued compensation". */
  did: z.string().min(1),
});

const say = z.enum(SAYS);
/** What a miss does on each measure every test is scored on (measures.ts). The user sets these when they confirm the plan. */
export const ScoringSchema = z.strictObject({ unasked: say, waste: say, point: say, happy: say });

export const Plan = z.strictObject({
  version: z.literal(1),
  goals: z.array(Goal).min(1),
  personas: z.array(Persona).min(1),
  services: z.array(ServiceBrief).default([]),
  tasks: z.array(Task).min(1),
  /** The agent's tools that change something. Each task says which of them its user asks for (`asks_for`). */
  changes: z.array(ChangeTool).default([]),
  scoring: ScoringSchema.default(DEFAULT_SCORING),
  seed: z.number().int(),
  fresh_per_round: z.number().int().min(0).default(3),
  /** Stop rules (SPEC §5.4): rounds go on until a round's core and fresh pass rates both reach the target. Before the
   * budget runs out, or after two rounds without progress, Claude Code asks the user instead of going on. */
  target_pass_rate: z.number().min(0).max(1).default(0.9),
  /**
   * After the fix rounds, cut the agent's token waste: find it in the last round's real requests (an opening that is
   * never cached, a prompt that keeps changing, big tool results carried through every call), fix what is safe to fix,
   * and run the core pairs once more to show what a conversation costs before and after, and that the agent still passes.
   */
  optimize_tokens: z.boolean().default(true),
  /** In that last round also measure Runta's own token saving: the last requests sent again with it off and on (SPEC §5.5). */
  token_saving_check: z.boolean().default(false),
  /** A cap on rounds, only when the user asks for one; unset, the budget is the limit. */
  max_rounds: z.number().int().positive().optional(),
  budget_usd: z.number().positive(),
  /** The open-mic.yaml LLM endpoint the simulated user, judge and fake services call (OpenAI or OpenAI-compatible).
   * Unset: the agent's first OpenAI or OpenAI-compatible endpoint, else OpenAI. */
  llm: z.string().min(1).optional(),
  /**
   * Models of an LLM endpoint for the simulated users and the judge. Left out, the user's own coding agent plays them
   * (Claude Code or Codex, running behind the one they talk to), so no key is needed for the testing side.
   */
  simulator: z.strictObject({ model: z.string().min(1) }).optional(),
  judge: z.strictObject({ model: z.string().min(1) }).optional(),
  /** Writes fake-service replies. Defaults to the simulator's model. */
  fake_service: z
    .strictObject({
      model: z.string().min(1).optional(),
      /**
       * How much the outside services' replies change between rounds, 0 to 1: the share of already-recorded replies
       * written anew each time they are asked for. 0 (the default) replays every recorded reply, so rounds compare
       * like for like; 1 writes every reply fresh. The task's facts stay true either way.
       */
      variation: z.number().min(0).max(1).default(0),
      /** Calls made to fail on purpose, to see how the agent copes. None unless the rate is above 0. */
      faults: Faults.optional(),
    })
    .optional(),
});

type Players = Pick<Plan, "simulator" | "judge" | "llm">;
/** Who plays the simulated users, the judge and the pretend services: the user's own coding agent, or models the plan names. */
export const playersOn = (plan: Players): "coding_agent" | "llm" => (plan.simulator || plan.judge || plan.llm ? "llm" : "coding_agent");

/** The model for each part. For the coding agent they are Claude Code's names: a quick one to talk, a strong one to judge. */
export function playerModels(plan: Players & Pick<Plan, "fake_service">): { simulator: string; judge: string; services: string } {
  if (playersOn(plan) === "coding_agent") return { simulator: "haiku", judge: "sonnet", services: "haiku" };
  if (!plan.simulator || !plan.judge) throw new Error("the plan names a model for only some of its players: name both simulator and judge, or neither (then the user's coding agent plays them)");
  return { simulator: plan.simulator.model, judge: plan.judge.model, services: plan.fake_service?.model ?? plan.simulator.model };
}

/** The plan as it runs: without the tasks and simulated users switched off in the plan form (never without all of them). */
export function activePlan(plan: Plan): Plan {
  const personas = plan.personas.filter((p) => !p.skip);
  const tasks = plan.tasks.filter((t) => !t.skip);
  return { ...plan, personas: personas.length ? personas : plan.personas, tasks: tasks.length ? tasks : plan.tasks };
}

export type Persona = z.infer<typeof Persona>;
export type PinnedReply = z.infer<typeof PinnedReply>;
export type ServiceBrief = z.infer<typeof ServiceBrief>;
export type Task = z.infer<typeof Task>;
export type Goal = z.infer<typeof Goal>;
export type Plan = z.infer<typeof Plan>;
