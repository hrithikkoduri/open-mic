// GitHub through Runta's own app (SPEC §5.8): the user connects it to their Runta organization once and picks the repos;
// a computer bound to a repo gets git and gh credentials Runta swaps in at its gateway, and a pull request made there is
// Runta's (runta-integration[bot]). Tested 2026-12-24 on a new fork.
// What Runta says it can reach is not always so: its list is a snapshot from when GitHub was connected, it keeps old names
// and repos of an app that was uninstalled. So a repo counts as reached only when Runta can read its branches.
import type { GithubRepo } from "./github.ts";
import type { Account } from "./playground.ts";

export interface RuntaRepo extends GithubRepo {
  id: number;
  installation_id: number;
  default_branch: string;
  private: boolean;
}
export interface Installation {
  installation_id: number;
  account_login: string;
  /** "User" or "Organization". */
  account_type: string;
  /** "all", or "selected". */
  repository_selection: string;
}

/** The repos and connections Runta knows, every page. */
export async function runtaRepos({ rest }: Account): Promise<{ repositories: RuntaRepo[]; installations: Installation[] }> {
  const repositories: RuntaRepo[] = [];
  const installations = new Map<number, Installation>();
  let page: string | null | undefined;
  do {
    const q = new URLSearchParams({ page_size: "100", ...(page && { page_token: page }) });
    const { data } = await rest.api<{ data: { repositories: RuntaRepo[]; installations?: Installation[]; next_page_token?: string | null } }>("GET", `/v2/github/repositories?${q}`);
    repositories.push(...data.repositories);
    for (const i of data.installations ?? []) installations.set(i.installation_id, i);
    page = data.next_page_token;
  } while (page);
  return { repositories, installations: [...installations.values()] };
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
export const sameRepo = (a: GithubRepo, b: GithubRepo) => same(a.owner, b.owner) && same(a.name, b.name);

/** Where the user ticks which repos the app may reach. */
export const installationPage = (i: Installation) =>
  i.account_type === "Organization"
    ? `https://github.com/organizations/${i.account_login}/settings/installations/${i.installation_id}`
    : `https://github.com/settings/installations/${i.installation_id}`;

/**
 * Whether a pull request can be opened on this repo through Runta.
 *   reached:   yes
 *   connect:   GitHub isn't connected for the repo's owner
 *   add:       it is, but this repo wasn't picked; `page` is where to tick it
 *   unseen:    it should be reached, and Runta can't: its list is behind
 */
export type Reach = { state: "reached"; repo: RuntaRepo; branches: string[] } | { state: "connect" } | { state: "add"; page: string } | { state: "unseen" };

export async function runtaReach(acct: Account, repo: GithubRepo): Promise<Reach> {
  const { repositories, installations } = await runtaRepos(acct);
  const listed = repositories.find((r) => sameRepo(r, repo));
  if (listed) {
    const branches = await acct.rest
      .api<{ data: { branches?: Array<{ name: string }> } }>("GET", `/v2/github/repositories/${listed.id}/branches`)
      .then(({ data }) => (data.branches ?? []).map((b) => b.name))
      .catch(() => undefined);
    if (branches) return { state: "reached", repo: listed, branches };
  }
  // Uninstalled and connected again, Runta lists both: the newest is the live one.
  const theirs = installations.filter((i) => same(i.account_login, repo.owner)).sort((a, b) => b.installation_id - a.installation_id)[0];
  if (!theirs) return { state: "connect" };
  return !listed && theirs.repository_selection === "selected" ? { state: "add", page: installationPage(theirs) } : { state: "unseen" };
}

/** A page for the user to connect GitHub in their own browser. It lasts an hour. */
export async function githubConnectPage({ rest }: Account, reason: string): Promise<string> {
  const { data } = await rest.api<{ data: { lifecycle: { authorization_url?: string } } }>("POST", "/v2/github/authorization-requests", { reason: reason.slice(0, 500) });
  if (!data.lifecycle.authorization_url) throw new Error("Runta made no page to connect GitHub");
  return data.lifecycle.authorization_url;
}

/** Takes a computer's GitHub access away, and its two keys with it: once the computer is deleted, those can't be removed. */
export async function disconnectGithub({ rest }: Account, runtimeId: string): Promise<void> {
  await rest.api("DELETE", `/v2/github/runtime-bindings/${runtimeId}`).catch(() => undefined); // it had none
}

/** Gives a computer the repo's access. Made anew each time: setting a computer's other keys takes Runta's own away. */
export async function connectGithub(acct: Account, runtimeId: string, repo: RuntaRepo): Promise<void> {
  await disconnectGithub(acct, runtimeId);
  await acct.rest.api("POST", "/v2/github/runtime-bindings", { runtime_id: runtimeId, repository_id: repo.id, branch: repo.default_branch });
}
