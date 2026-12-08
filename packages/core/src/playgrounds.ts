// Named playgrounds (SPEC §5.9): one repo, one agent-playground.yaml (how to run the agent), and one playground per
// goal, each with its own plan, state, branch and computers.
//   .agent-playground/prices.yaml              shared by the repo's playgrounds
//   .agent-playground/recorded-replies.json    shared: the fake service's recorded replies
//   .agent-playground/<name>/plan.yaml         the playground's plan
//   .agent-playground/<name>/state/            its rounds (gitignored)
//   .agent-playground/<name>/report.json       write_report's data
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

export interface PlaygroundRef {
  repo: string;
  name: string;
}

/** Lowercase words joined by single hyphens, so `--` can separate it from the rest of a computer name. */
const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const MAX_NAME_LENGTH = 30;

/** Why a playground name can't be used, or undefined when it can. */
export function nameProblem(name: string): string | undefined {
  if (!NAME.test(name)) return `"${name}" isn't a playground name: use lowercase letters, digits and single hyphens, like "wrong-booking"`;
  if (name.length > MAX_NAME_LENGTH) return `"${name}" is longer than ${MAX_NAME_LENGTH} characters`;
  return undefined;
}

export const playgroundsRoot = (repo: string) => join(repo, ".agent-playground");
export const playgroundDir = (pg: PlaygroundRef) => join(playgroundsRoot(pg.repo), pg.name);
export const planFile = (pg: PlaygroundRef) => join(playgroundDir(pg), "plan.yaml");
export const stateDir = (pg: PlaygroundRef) => join(playgroundDir(pg), "state");
export const reportFile = (pg: PlaygroundRef) => join(playgroundDir(pg), "report.json");
export const pricesFile = (repo: string) => join(playgroundsRoot(repo), "prices.yaml");
export const recordingsFile = (repo: string) => join(playgroundsRoot(repo), "recorded-replies.json");
/** The git branch a playground's round commits go on. */
export const playgroundBranch = (name: string) => `agent-playground/${name}`;
/** The .gitignore line that keeps every playground's state out of git. */
export const STATE_IGNORE = ".agent-playground/*/state/";

/** The repo's playgrounds: folders under .agent-playground/ with a valid name and a plan.yaml. */
export function listPlaygrounds(repo: string): string[] {
  const root = playgroundsRoot(repo);
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !nameProblem(d.name) && existsSync(join(root, d.name, "plan.yaml")))
    .map((d) => d.name)
    .sort();
}

/** The playground a call means: the one named, or the repo's only one. Errors say what to do. */
export function resolvePlayground(repo: string, name?: string): PlaygroundRef {
  if (name) {
    const problem = nameProblem(name);
    if (problem) throw new Error(problem);
    return { repo, name };
  }
  const names = listPlaygrounds(repo);
  if (names.length === 1) return { repo, name: names[0] };
  if (names.length === 0) throw new Error("this repo has no playground yet: call start_playground with a name for the goal");
  throw new Error(`this repo has ${names.length} playgrounds (${names.join(", ")}): pass playground with one of them`);
}
