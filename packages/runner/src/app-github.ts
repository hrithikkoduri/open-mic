// GitHub for the desktop app (apps/desktop), as JSON: how a session's pull request is opened, the user's part in it, and
// the repos to pick an agent from.
//   open-mic repos --json                        the user's repos, or what is needed to list them
//   open-mic submit --json --form github:<what>  connect, skip, want or open (app-studio.ts submitJson)
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { approvedFile, type PlaygroundRef } from "@open-mic/core";
import { type Account, account, gh, githubConnectPage, type GithubStep, githubStep, installationPage, laptopGithubToken, repoHash, runtaRepos, skipGithub, wantPullRequest } from "@open-mic/runta";
import { type FormStep, loginStep } from "./key-flows.ts";
import { openPullRequest } from "./pull-request.ts";

const signedIn = (): Account | undefined => {
  try {
    return account();
  } catch {
    return undefined;
  }
};

/** The app asks every couple of seconds, and this asks GitHub and Runta: kept briefly, less so while the user is on GitHub. */
const freshMs = (s: GithubStep) => (s.via ? 0 : s.ask ? 5_000 : 30_000);
const stepCache = (pg: PlaygroundRef) => join(tmpdir(), `open-mic-github-${repoHash(pg.repo)}-${pg.name}.json`);
export async function githubFor(pg: PlaygroundRef): Promise<GithubStep | undefined> {
  const file = stepCache(pg);
  const confirmed = existsSync(approvedFile(pg)); // confirming the plan is what lets anything be settled
  try {
    const kept = JSON.parse(readFileSync(file, "utf8")) as { at: number; confirmed: boolean; step: GithubStep };
    if (kept.confirmed === confirmed && Date.now() - kept.at < freshMs(kept.step)) return kept.step;
  } catch {
    // nothing kept
  }
  const step = await githubStep(pg, signedIn());
  if (step) writeFileSync(file, JSON.stringify({ at: Date.now(), confirmed, step }), { mode: 0o600 });
  return step;
}

/** What the user did in the app about GitHub. `value`: {playground}. */
export async function submitGithub(what: string, repo: string, value: string): Promise<{ ok: true; saved?: string; open?: string }> {
  if (what === "connect") return { ok: true, open: await githubConnectPage(account()) };
  const { playground } = JSON.parse(value || "{}") as { playground?: string };
  if (!playground) throw new Error("which session?");
  const pg = { repo, name: playground };
  rmSync(stepCache(pg), { force: true });
  if (what === "skip") return { ok: true, saved: skipGithub(pg).via };
  if (what === "want") {
    wantPullRequest(pg);
    return { ok: true };
  }
  if (what === "open") return { ok: true, saved: await openPullRequest(pg) };
  throw new Error(`github:${what}`);
}

export interface PickRepo {
  slug: string;
  private: boolean;
  /** When it last changed, where that is known. */
  pushed_at?: string;
}
export interface ReposAnswer {
  repos: PickRepo[];
  /** What is needed first, when there is nothing to list from: a Runta account, or GitHub connected to it. */
  ask?: "login" | "connect";
  login?: Omit<FormStep, "check" | "save">;
  /** Where to let Runta reach more repos, once GitHub is connected to it. */
  more?: string;
  /** Where `submit` can be asked from: this is about no repo in particular. */
  home: string;
}

/** Newest first; a repo both know is one, with what the laptop's login says of it (Runta's list keeps old names). */
export function mergeRepos(mine: PickRepo[], runta: PickRepo[]): PickRepo[] {
  const seen = new Set(mine.map((r) => r.slug.toLowerCase()));
  return [...mine, ...runta.filter((r) => !seen.has(r.slug.toLowerCase()))].sort((a, b) => (b.pushed_at ?? "").localeCompare(a.pushed_at ?? "") || a.slug.localeCompare(b.slug));
}

export async function reposJson() {
  const home = homedir();
  const acct = signedIn();
  const login = Boolean(laptopGithubToken());
  const mine = login
    ? (await gh<Array<Array<{ full_name: string; private: boolean; pushed_at: string }>>>("api", "--paginate", "--slurp", "user/repos?per_page=100&sort=pushed"))
        .flat()
        .map((r) => ({ slug: r.full_name, private: r.private, pushed_at: r.pushed_at }))
    : [];
  const known = acct && (await runtaRepos(acct).catch(() => undefined));
  // With a login here, that list is whole and up to date; Runta's has names from before a rename.
  const theirs = login ? [] : (known?.repositories ?? []).map((r) => ({ slug: `${r.owner}/${r.name}`, private: r.private }));
  const repos = mergeRepos(mine, theirs);
  const newest = known?.installations.sort((a, b) => b.installation_id - a.installation_id)[0];
  const answer: ReposAnswer = { repos, home, ...(newest && { more: installationPage(newest) }) };
  if (!repos.length && !acct) {
    const { check: _check, save: _save, ...form } = loginStep();
    Object.assign(answer, { ask: "login", login: form });
  } else if (!repos.length) answer.ask = "connect";
  console.log(JSON.stringify(answer));
}
