// GitHub through Runta (SPEC §5.8): the user connects GitHub to their Runta organization once and picks the repos;
// a computer bound to a repo gets git and gh credentials as "runta-secret-stub", swapped for a real token by Runta's
// gateway. Tested 2026-12-08: push to a new branch and `gh pr create` both work (the PR's author is the
// runta-integration app), and a private repo the user didn't pick is invisible (404).
import { execFileSync } from "node:child_process";
import type { Account } from "./playground.ts";

export interface GithubRepo {
  owner: string;
  name: string;
}

export interface RuntaGithubRepo extends GithubRepo {
  id: number;
  default_branch: string;
  private: boolean;
}

/** owner/name from a GitHub remote URL (https or ssh), or undefined for anything else. */
export function parseGithubUrl(url: string): GithubRepo | undefined {
  const m = /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(url.trim());
  return m ? { owner: m[1], name: m[2] } : undefined;
}

/** The repo's GitHub repo: its `origin` if that is on GitHub, else the first remote that is. */
export function githubRepoOf(repoDir: string): GithubRepo | undefined {
  let lines: string[];
  try {
    lines = execFileSync("git", ["remote", "-v"], { cwd: repoDir, encoding: "utf8" }).split("\n");
  } catch {
    return undefined;
  }
  const remotes = lines.flatMap((l) => {
    const [remote, url] = l.split(/\s+/);
    const repo = url ? parseGithubUrl(url) : undefined;
    return repo ? [{ remote, repo }] : [];
  });
  return (remotes.find((r) => r.remote === "origin") ?? remotes[0])?.repo;
}

/** The repo as Runta sees it, or undefined when GitHub isn't connected for it (not installed, or not picked). */
export async function runtaGithubRepo({ rest }: Account, repo: GithubRepo): Promise<RuntaGithubRepo | undefined> {
  let page: string | null | undefined;
  do {
    const q = new URLSearchParams({ page_size: "100", ...(page && { page_token: page }) });
    const { data } = await rest.api<{ data: { repositories: RuntaGithubRepo[]; next_page_token?: string | null } }>("GET", `/v2/github/repositories?${q}`);
    const found = data.repositories.find((r) => r.owner.toLowerCase() === repo.owner.toLowerCase() && r.name.toLowerCase() === repo.name.toLowerCase());
    // The list can outlive the access: after the user uninstalled Runta's GitHub app it still listed the repo, while
    // reading the repo's branches returned 404 (2026-12-08). Only a repo Runta can read counts as connected.
    if (found)
      return (await rest.api("GET", `/v2/github/repositories/${found.id}/branches`).then(
        () => true,
        () => false,
      ))
        ? found
        : undefined;
    page = data.next_page_token;
  } while (page);
  return undefined;
}

/** A link for the user to connect GitHub (and pick the repo) in their own browser. Expires in an hour. */
export async function githubConnectLink({ rest }: Account, repo: GithubRepo): Promise<string> {
  const { data } = await rest.api<{ data: { lifecycle: { authorization_url?: string } } }>("POST", "/v2/github/authorization-requests", {
    reason: `Agent Playground: push the playground's fixes to a branch of ${repo.owner}/${repo.name} and open a pull request`,
  });
  if (!data.lifecycle.authorization_url) throw new Error("Runta made no GitHub authorization link");
  return data.lifecycle.authorization_url;
}

/** Gives a computer the repo's credentials (Runta also checks it out under /root/workspace; we don't use that copy). */
export async function bindGithubRepo({ rest }: Account, runtimeId: string, repo: RuntaGithubRepo): Promise<void> {
  const { data } = await rest.api<{ data: { bindings?: Array<{ repository_id: number }> } }>("GET", `/v2/github/runtime-bindings/${runtimeId}`).catch(() => ({ data: { bindings: [] } }));
  if (data.bindings?.some((b) => b.repository_id === repo.id)) return;
  await rest.api("POST", "/v2/github/runtime-bindings", { runtime_id: runtimeId, repository_id: repo.id, branch: repo.default_branch });
}

/** On the playground computer: which GitHub repo and base branch the PR goes to (setup writes it). */
export const GITHUB_FILE = "/opt/agent-playground/github.json";

export interface PlaygroundGithub extends GithubRepo {
  base_branch: string;
}

/** The repo's branches as Runta last saw them on GitHub. */
export async function githubBranches({ rest }: Account, repo: RuntaGithubRepo): Promise<string[]> {
  const { data } = await rest.api<{ data: { branches?: Array<{ name: string }> } }>("GET", `/v2/github/repositories/${repo.id}/branches`).catch(() => ({ data: { branches: [] } }));
  return (data.branches ?? []).map((b) => b.name);
}

/** The PR's base: the branch the laptop is on if GitHub has it, else the repo's default branch. */
export function baseBranch(laptopBranch: string | undefined, onGithub: string[], defaultBranch: string): string {
  return laptopBranch && onGithub.includes(laptopBranch) ? laptopBranch : defaultBranch;
}
