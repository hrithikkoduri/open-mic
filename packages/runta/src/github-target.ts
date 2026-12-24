// Where a session's fixes go: the user's own repo, or their fork of someone else's, and who opens the pull request there
// (Runta's GitHub app, or the user's own login). Settled on the laptop once the plan is confirmed, and kept beside the
// plan (.open-mic/<playground>/github.json), so setup, the app and the end of the run all go by the same answer.
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { playgroundDir, readApproved, type PlaygroundRef } from "@open-mic/core";
import { runtaReach, runtaRepos, sameRepo, type Reach } from "./github-app.ts";
import { approvedSince } from "./github-connect.ts";
import { githubRepoOf, laptopGithubToken, type GithubRepo } from "./github.ts";
import type { Account } from "./playground.ts";

/** runta: Runta's app opens it. login: the user's own gh login. none: they skipped it, and can open it at the end. */
export type Via = "runta" | "login" | "none";
export interface GithubTarget {
  repo: GithubRepo;
  /** The repo it was forked from, when the user's agent is someone else's. */
  fork_of?: GithubRepo;
  via?: Via;
  /** When it was settled whose repo it is, in ms: a list of repos older than a fork can't have it. */
  at?: number;
  /** They skipped before it could be told whose repo it is: that is found out if they want it after all. */
  unsettled?: boolean;
  /** They asked for the pull request after skipping it: open it as soon as it is settled how. */
  wanted?: boolean;
  /** Opened from here, after the run. */
  pr?: { url: string; number: number };
}

export const slugOfRepo = (r: GithubRepo) => `${r.owner}/${r.name}`;
const targetFile = (pg: PlaygroundRef) => join(playgroundDir(pg), "github.json");
export function readTarget(pg: PlaygroundRef): GithubTarget | undefined {
  try {
    return existsSync(targetFile(pg)) ? (JSON.parse(readFileSync(targetFile(pg), "utf8")) as GithubTarget) : undefined;
  } catch {
    return undefined; // being written
  }
}
export function writeTarget(pg: PlaygroundRef, target: GithubTarget): GithubTarget {
  mkdirSync(dirname(targetFile(pg)), { recursive: true });
  writeFileSync(targetFile(pg), JSON.stringify(target, null, 2) + "\n");
  return target;
}

const run = promisify(execFile);
/** The laptop's gh, as JSON. Throws when gh is missing, signed out or refused. */
export const gh = async <T>(...args: string[]): Promise<T> => JSON.parse((await run("gh", args, { encoding: "utf8", timeout: 30_000, maxBuffer: 32 * 1024 * 1024 })).stdout) as T;

export interface RepoFacts {
  /** The user can push to it. Undefined: nothing here can tell. */
  mine?: boolean;
  private?: boolean;
  default_branch?: string;
}
/** What the laptop's GitHub login knows about a repo; without one, only whether it is public. */
export async function repoFacts(repo: GithubRepo): Promise<RepoFacts> {
  if (laptopGithubToken()) {
    const r = await gh<{ permissions?: { push?: boolean }; private: boolean; default_branch: string }>("api", `repos/${slugOfRepo(repo)}`).catch(() => undefined);
    if (r) return { mine: Boolean(r.permissions?.push), private: r.private, default_branch: r.default_branch };
  }
  const open = await publicRepo(repo);
  return open ? { private: false, default_branch: open.default_branch } : {};
}

interface PublicRepo {
  default_branch: string;
  parent?: { full_name: string };
}
async function publicRepo(repo: GithubRepo): Promise<PublicRepo | undefined> {
  const res = await fetch(`https://api.github.com/repos/${slugOfRepo(repo)}`, { headers: { accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(10_000) }).catch(() => undefined);
  return res?.ok ? ((await res.json()) as PublicRepo) : undefined;
}

/** The user's fork of a repo, made now if they have none. GitHub keeps one a person, so an older one is used as it is. */
export async function ensureFork(of: GithubRepo): Promise<GithubRepo> {
  const { full_name } = await gh<{ full_name: string }>("api", "-X", "POST", `repos/${slugOfRepo(of)}/forks`, "-F", "default_branch_only=true");
  const [owner, name] = full_name.split("/");
  return { owner, name };
}

/** What is the user's to do before the tests move to Runta, or how it is settled. */
export interface GithubStep {
  /** The agent's own repo: "SWE-agent/mini-swe-agent". */
  repo: string;
  mine?: boolean;
  public: boolean;
  /** Where the pull request goes, once known. */
  target?: string;
  fork_of?: string;
  via?: Via;
  /** connect: connect GitHub. add: let Runta reach this repo. refresh: approve it again, so Runta sees it. fork: fork it on GitHub first. */
  ask?: "connect" | "add" | "refresh" | "fork";
  /** For `add` and `fork`: the page on GitHub. */
  page?: string;
  /** Skipping still gives a pull request, from their own login. */
  login: boolean;
  wanted?: boolean;
}

/**
 * How the pull request will be opened, settled as far as it can be without asking. Only once the plan is confirmed is
 * anything decided or made; before that it only says what is so.
 */
export async function githubStep(pg: PlaygroundRef, acct: Account | undefined): Promise<GithubStep | undefined> {
  const repo = githubRepoOf(pg.repo);
  if (!repo) return undefined; // not on GitHub: there is no pull request to open
  const login = Boolean(laptopGithubToken());
  const kept = readTarget(pg);
  const say = (t: GithubTarget | undefined, more: Partial<GithubStep> = {}): GithubStep => ({
    repo: slugOfRepo(repo),
    public: true,
    login,
    ...(t && {
      target: slugOfRepo(t.repo),
      mine: !t.fork_of,
      ...(t.fork_of && { fork_of: slugOfRepo(t.fork_of) }),
      ...(t.via && { via: t.via }),
      ...(t.wanted && { wanted: true }),
    }),
    ...more,
  });
  if (kept?.via) return say(kept);

  const known = kept?.unsettled ? undefined : kept;
  const facts = known ? undefined : await repoFacts(repo);
  const isPublic = facts ? facts.private !== true : true;
  if (!readApproved(pg) || !acct) return say(known, { ...(facts && { mine: facts.mine }), public: isPublic });

  const wanted = kept?.wanted && { wanted: true };
  const settled = known ?? (await settle(repo, facts!, acct));
  if (!settled) return say(undefined, { mine: false, ask: "connect", ...wanted });
  if ("page" in settled) return say(undefined, { mine: false, ask: "fork", page: settled.page, ...wanted });
  const target = writeTarget(pg, { at: Date.now(), ...settled, ...wanted });
  const reach = await runtaReach(acct, target.repo);
  const next = nextStep(reach, login, reach.state === "unseen" && (await approvedSince(acct, target.at ?? 0)));
  if (next.via) return say(writeTarget(pg, { ...target, via: next.via }), { public: isPublic });
  return say(target, { public: isPublic, ask: next.ask, ...(next.page && { page: next.page }) });
}

/** What Runta's reach means for the user: nothing to do, or the one thing that is theirs. */
export function nextStep(reach: Reach, login: boolean, approvedAgain = false): { via?: Via; ask?: "connect" | "add" | "refresh"; page?: string } {
  if (reach.state === "reached") return { via: "runta" };
  if (reach.state === "add") return { ask: "add", page: reach.page };
  // Connected, and Runta doesn't see it: approving again refreshes its list. When that didn't help, nothing they can do will.
  if (reach.state === "unseen") return approvedAgain ? { via: login ? "login" : "none" } : { ask: "refresh" };
  return { ask: "connect" };
}

/** Whose repo the pull request goes to. Undefined: GitHub must be connected before it can be told. */
async function settle(repo: GithubRepo, facts: RepoFacts, acct: Account): Promise<GithubTarget | { page: string } | undefined> {
  if (facts.mine) return { repo };
  if (facts.mine === false) return { repo: await ensureFork(repo), fork_of: repo };
  // No login here to ask. Whom Runta is connected for says who the user is.
  const { repositories, installations } = await runtaRepos(acct);
  if (repositories.some((r) => sameRepo(r, repo)) || installations.some((i) => i.account_login.toLowerCase() === repo.owner.toLowerCase())) return { repo };
  const me = installations.filter((i) => i.account_type === "User").sort((a, b) => b.installation_id - a.installation_id)[0];
  if (!me) return undefined;
  const fork = { owner: me.account_login, name: repo.name };
  const there = await publicRepo(fork);
  return there?.parent?.full_name.toLowerCase() === slugOfRepo(repo).toLowerCase() ? { repo: fork, fork_of: repo } : { page: `https://github.com/${slugOfRepo(repo)}/fork` };
}

/** They skipped connecting: their own login opens it, or nobody does for now. */
export function skipGithub(pg: PlaygroundRef): GithubTarget {
  const repo = githubRepoOf(pg.repo);
  const target = readTarget(pg) ?? (repo && { repo, unsettled: true });
  if (!target) throw new Error("this agent isn't on GitHub");
  return writeTarget(pg, { ...target, via: laptopGithubToken() ? "login" : "none", wanted: undefined });
}

/** After a run with no pull request: they want one. How it is opened is settled again, from the start. */
export function wantPullRequest(pg: PlaygroundRef): void {
  const target = readTarget(pg);
  if (target) writeTarget(pg, { ...target, via: undefined, wanted: true });
}
