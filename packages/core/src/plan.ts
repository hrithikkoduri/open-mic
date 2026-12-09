// The plan Claude Code writes from the user's goals (.agent-playground/plan.yaml).
// Shape only; count limits and cross-checks belong to check_plan (ROADMAP M5).
import { z } from "zod";

const id = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "lowercase letters, digits and dashes");

export const Persona = z.strictObject({
  id,
  name: z.string().min(1),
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
  /** Matches a `services[].name` in agent-playground.yaml. */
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
  /** Who the user is and what they want, in the third person; the persona says it in their own words (e.g. "Taylor Lee, flying SFO to LA today, wants seat 12C"). */
  opening: z.string().min(1),
  /** Facts the simulated user knows but only gives when asked. */
  hidden_details: z.array(z.string()).default([]),
  success_criteria: z.array(z.string().min(1)).min(1),
  /** Per service: what is true in this task, e.g. "order 123 exists and has shipped". */
  service_facts: z.record(z.string(), z.string()).default({}),
  /** A command run on the agent computer, in the repo, before each pair of this task: loads the data the task needs (SQL, the app's own API, fixtures). */
  prepare: z.string().min(1).optional(),
  max_turns: z.number().int().positive().optional(),
  timeout_s: z.number().int().positive().optional(),
});

export const Goal = z.strictObject({ id, text: z.string().min(1) });

export const Plan = z.strictObject({
  version: z.literal(1),
  goals: z.array(Goal).min(1),
  personas: z.array(Persona).min(1),
  services: z.array(ServiceBrief).default([]),
  tasks: z.array(Task).min(1),
  seed: z.number().int(),
  fresh_per_round: z.number().int().min(0).default(3),
  /** Stop rules (SPEC §5.4): rounds go on until a round's core and fresh pass rates both reach the target. Before the
   * budget runs out, or after two rounds without progress, Claude Code asks the user instead of going on. */
  target_pass_rate: z.number().min(0).max(1).default(0.9),
  /** After the rounds, run the core pairs once more with Runta's token saving on and report the saving (SPEC §5.5). */
  token_saving_check: z.boolean().default(true),
  /** A cap on rounds, only when the user asks for one; unset, the budget is the limit. */
  max_rounds: z.number().int().positive().optional(),
  budget_usd: z.number().positive(),
  /** The agent-playground.yaml LLM endpoint the simulated user, judge and fake services call (OpenAI or OpenAI-compatible).
   * Unset: the agent's first OpenAI or OpenAI-compatible endpoint, else OpenAI. */
  llm: z.string().min(1).optional(),
  simulator: z.strictObject({ model: z.string().min(1) }),
  judge: z.strictObject({ model: z.string().min(1) }),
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
    })
    .optional(),
});

export type Persona = z.infer<typeof Persona>;
export type PinnedReply = z.infer<typeof PinnedReply>;
export type ServiceBrief = z.infer<typeof ServiceBrief>;
export type Task = z.infer<typeof Task>;
export type Goal = z.infer<typeof Goal>;
export type Plan = z.infer<typeof Plan>;
