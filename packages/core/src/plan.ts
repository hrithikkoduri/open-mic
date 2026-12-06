// The plan Claude Code writes from the user's goals (.agent-playground/plan.yaml).
// Shape only; count limits and cross-checks belong to check_plan (ROADMAP M5).
import { z } from "zod";

const id = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "lowercase letters, digits and dashes");

export const Persona = z.object({
  id,
  name: z.string().min(1),
  clarity: z.enum(["vague", "mixed", "precise"]),
  expertise: z.enum(["novice", "familiar", "expert"]),
  patience: z.enum(["low", "medium", "high"]),
  tone: z.enum(["calm", "warm", "curt", "angry", "anxious"]).default("calm"),
  /** BCP 47 tag, or a mix joined with "+", e.g. "es" or "hi+en". */
  language: z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]+)*(\+[a-z]{2,3}(-[A-Za-z0-9]+)*)*$/).default("en"),
  /** e.g. "changes the goal mid-task", "contradicts itself", "pushes for something unsafe", "typos". */
  behaviours: z.array(z.string()).default([]),
  /** How they write beyond tone and language: length, slang, typos. */
  voice: z.string().min(1),
});

/** A fixed reply from a fake external service, served while the task runs. */
export const Fixture = z.object({
  service: z.string().min(1),
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
  path: z.string().startsWith("/"),
  /** Optional substring the request body must contain. */
  match: z.string().optional(),
  status: z.number().int().min(100).max(599).default(200),
  body: z.unknown(),
});

export const Task = z.object({
  id,
  title: z.string().min(1),
  goal_ids: z.array(id).min(1),
  /** What the user wants, before the persona puts it in their own words. */
  opening: z.string().min(1),
  /** Facts the simulated user knows but only gives when asked. */
  hidden_details: z.array(z.string()).default([]),
  success_criteria: z.array(z.string().min(1)).min(1),
  fixtures: z.array(Fixture).default([]),
  max_turns: z.number().int().positive().optional(),
  timeout_s: z.number().int().positive().optional(),
});

export const Goal = z.object({ id, text: z.string().min(1) });

export const Plan = z.object({
  version: z.literal(1),
  goals: z.array(Goal).min(1),
  personas: z.array(Persona).min(1),
  tasks: z.array(Task).min(1),
  seed: z.number().int(),
  fresh_per_round: z.number().int().min(0).default(5),
  max_rounds: z.number().int().positive().default(4),
  budget_usd: z.number().positive(),
  simulator: z.object({ model: z.string().min(1) }),
  judge: z.object({ model: z.string().min(1) }),
});

export type Persona = z.infer<typeof Persona>;
export type Fixture = z.infer<typeof Fixture>;
export type Task = z.infer<typeof Task>;
export type Goal = z.infer<typeof Goal>;
export type Plan = z.infer<typeof Plan>;
