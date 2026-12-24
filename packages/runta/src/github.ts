// GitHub for the pull request (SPEC §5.8), with the user's own GitHub login: the laptop's `gh auth token`, stored as
// Runta secrets that Runta's gateway adds to the playground computer's requests to GitHub. That computer only holds a
// stub, so Claude Code there runs plain `git push` and `gh pr create` as the user, and the token never sits on it.
// Tested 2026-12-09: gh api user → the user; git reads this repo; git on another repo is refused (path rule).
import { execFileSync } from "node:child_process";

export interface GithubRepo {
  owner: string;
  name: string;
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

/** The laptop's GitHub login (`gh auth token`), or undefined when gh isn't installed or signed in. */
export function laptopGithubToken(): string | undefined {
  try {
    return execFileSync("gh", ["auth", "token"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || undefined;
  } catch {
    return undefined;
  }
}

/** The repo's default branch and branch names on GitHub, read with the laptop's own git. */
export function laptopGithubBranches(repoDir: string): { default_branch: string; branches: string[] } {
  const out = execFileSync("git", ["ls-remote", "--symref", "--heads", "origin"], { cwd: repoDir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const branches = [...out.matchAll(/refs\/heads\/(\S+)$/gm)].map((m) => m[1]);
  const head = /^ref: refs\/heads\/(\S+)\s+HEAD/m.exec(execFileSync("git", ["ls-remote", "--symref", "origin", "HEAD"], { cwd: repoDir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
  return { default_branch: head?.[1] ?? branches[0] ?? "main", branches };
}

/** The stub the playground computer sends; Runta's gateway swaps in the real token. */
export const GITHUB_STUB = "open-mic-stub";
export const GITHUB_TOKEN_SECRET = "open-mic-github";
export const GITHUB_BASIC_SECRET = "open-mic-github-basic";
/** git over HTTPS sends Basic auth: user x-access-token, the token as password. */
export const githubBasic = (token: string) => Buffer.from(`x-access-token:${token}`).toString("base64");

/** Runta's key-swap rules: gh's API calls, and git for this one repo only. */
export function githubSecretRules(repo: GithubRepo, tokenSecretId: string, basicSecretId: string) {
  return [
    { secret_id: tokenSecretId, egress_rules: [{ host_pattern: "api.github.com", action: "header", name: "Authorization", value_template: "token ${secret}" }] },
    {
      secret_id: basicSecretId,
      egress_rules: [{ host_pattern: "github.com", path_pattern: `/${repo.owner}/${repo.name}*`, action: "header", name: "Authorization", value_template: "Basic ${secret}" }],
    },
  ];
}

/** git on the playground computer: the stub as its password, so Runta's gateway can put the real one in. */
export const gitStubCredentials = `git config --global credential.helper '!f() { echo username=x-access-token; echo password=${GITHUB_STUB}; }; f'`;

/** Which base branch the PR goes into: the laptop's branch when GitHub has it, else the repo's default. */
export function baseBranch(laptopBranch: string | undefined, onGithub: string[], defaultBranch: string): string {
  return laptopBranch && onGithub.includes(laptopBranch) ? laptopBranch : defaultBranch;
}

/** On the playground computer: which GitHub repo and base branch the PR goes to (setup writes it). */
export const GITHUB_FILE = "/opt/open-mic/github.json";

export interface PlaygroundGithub extends GithubRepo {
  base_branch: string;
  /** Who opens it: Runta's GitHub app, or the user's own login. */
  via?: "runta" | "login";
  /** The original, when the repo is the user's fork: never the pull request's target. */
  fork_of?: string;
}
