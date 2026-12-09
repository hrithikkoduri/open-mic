// Named playgrounds (SPEC §5.9): one repo, one open-mic.yaml (how to run the agent), and one playground per
// goal, each with its own plan, state, branch and computers.
//   .open-mic/prices.yaml              shared by the repo's playgrounds
//   .open-mic/recorded-replies.json    shared: the fake service's recorded replies
//   .open-mic/<name>/plan.yaml         the playground's plan
//   .open-mic/<name>/state/            its rounds
//   .open-mic/<name>/report.json       write_report's data
//   .open-mic/<name>/report.md         the report in plain words: the pull request's text
// None of it is ever committed (own-files.ts).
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

export const playgroundsRoot = (repo: string) => join(repo, ".open-mic");
export const playgroundDir = (pg: PlaygroundRef) => join(playgroundsRoot(pg.repo), pg.name);
export const planFile = (pg: PlaygroundRef) => join(playgroundDir(pg), "plan.yaml");
export const stateDir = (pg: PlaygroundRef) => join(playgroundDir(pg), "state");
export const reportFile = (pg: PlaygroundRef) => join(playgroundDir(pg), "report.json");
/** The report in plain words, from the repo's root. It becomes the pull request's text. */
export const reportTextPath = (name: string) => `.open-mic/${name}/report.md`;
export const pricesFile = (repo: string) => join(playgroundsRoot(repo), "prices.yaml");
export const recordingsFile = (repo: string) => join(playgroundsRoot(repo), "recorded-replies.json");
/** The token waste found in the last round's requests (the token_findings tool writes it). */
export const tokenFindingsFile = (pg: PlaygroundRef) => join(stateDir(pg), "token-findings.json");
/** The git branch a playground's round commits go on. */
export const playgroundBranch = (name: string) => `open-mic/${name}`;

/** The repo's playgrounds: folders under .open-mic/ with a valid name and a plan.yaml. */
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
