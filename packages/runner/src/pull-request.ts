// The pull request, when it isn't the coding agent on Runta that opens it: after a run whose user skipped GitHub, and to
// the original owners of a repo the user forked. The one made on the way (rounds-guide prSteps) needs none of this.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { playgroundBranch, playgroundDir, type PlaygroundRef } from "@open-mic/core";
import {
  type Account,
  account,
  connectGithub,
  disconnectGithub,
  gh,
  type GithubRepo,
  laptopGithubToken,
  mustSh,
  playgroundRepoPath,
  putFile,
  readTarget,
  repoFacts,
  type RuntaRepo,
  type RuntimeLike,
  runtaReach,
  sh,
  slugOfRepo,
  writeTarget,
} from "@open-mic/runta";
import { bringBranchHome, computersOf } from "./finish.ts";

const git = (repo: string, ...args: string[]) =>
  execFileSync("git", args, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } }).trim();

/** The report is the pull request's text (write_report); its first line is the title. */
export function requestText(report: string | undefined): { title: string; body: string } {
  const credit = "Tested and fixed on [Runta](https://runta.com) against simulated users.";
  const title = /^#\s+(.+)$/m.exec(report ?? "")?.[1]?.trim();
  return { title: title ? `Open Mic: ${title}` : "Open Mic: fixes from simulated tests", body: `${credit}\n\n${report?.replace(/^#\s+.+\n+/, "") ?? ""}`.trim() + "\n" };
}
const textOf = (pg: PlaygroundRef) => {
  const file = join(playgroundDir(pg), "report.md");
  return requestText(existsSync(file) ? readFileSync(file, "utf8") : undefined);
};
const numberOf = (url: string) => Number(url.split("/").at(-1));

/** The fixes' branch and the report on this computer: brought home when they are still on the playground computer. */
async function branchHere(acct: Account, pg: PlaygroundRef): Promise<string> {
  const { playground } = await computersOf(acct, pg);
  let home: string | undefined;
  if (playground && String(playground.cachedInfo.status) === "running") {
    home = await bringBranchHome(playground, pg);
    const report = await sh(playground, `cat ${playgroundRepoPath(pg.repo)}/.open-mic/${pg.name}/report.md 2>/dev/null`, 30);
    if (report.code === 0 && report.out.trim()) writeFileSync(join(playgroundDir(pg), "report.md"), report.out);
  }
  const branch = home ?? playgroundBranch(pg.name);
  try {
    git(pg.repo, "rev-parse", "--verify", `refs/heads/${branch}`);
  } catch {
    throw new Error("The fixes aren't on this Mac yet. Open the session on Runta first, then try again.");
  }
  return branch;
}

/** Opens it now, the way that was settled (github-target.ts): on a short-lived computer of Runta's, or with the user's login. */
export async function openPullRequest(pg: PlaygroundRef): Promise<string> {
  const target = readTarget(pg);
  if (!target?.via || target.via === "none") throw new Error("GitHub isn't connected yet.");
  const acct = account();
  const branch = await branchHere(acct, pg);
  const url = target.via === "runta" ? await throughRunta(acct, pg, branch, await reached(acct, target.repo)) : await withLogin(pg, branch);
  writeTarget(pg, { ...target, wanted: undefined, pr: { url, number: numberOf(url) } });
  return url;
}

async function withLogin(pg: PlaygroundRef, branch: string): Promise<string> {
  const { repo } = readTarget(pg)!;
  const { default_branch = "main" } = await repoFacts(repo);
  git(pg.repo, "-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential", "push", `https://github.com/${slugOfRepo(repo)}.git`, `refs/heads/${branch}:refs/heads/${branch}`);
  return create(slugOfRepo(repo), branch, default_branch, textOf(pg));
}

/** With the user's own gh. Answers its address. */
async function create(repo: string, head: string, base: string, { title, body }: { title: string; body: string }): Promise<string> {
  return (await gh<{ html_url: string }>("api", "-X", "POST", `repos/${repo}/pulls`, "-f", `title=${title}`, "-f", `head=${head}`, "-f", `base=${base}`, "-f", `body=${body}`)).html_url;
}

async function reached(acct: Account, repo: GithubRepo): Promise<RuntaRepo> {
  const reach = await runtaReach(acct, repo);
  if (reach.state !== "reached") throw new Error(`Runta can't reach ${slugOfRepo(repo)} on GitHub right now.`);
  return reach.repo;
}

/** On a short-lived computer: what is done there with git and gh is Runta's app. `access`: the repo it is let in for. */
export async function throughRunta(acct: Account, pg: PlaygroundRef, branch: string, access: RuntaRepo): Promise<string> {
  const { repo } = readTarget(pg)!;
  const { title, body } = textOf(pg);
  const bundle = join(mkdtempSync(join(tmpdir(), "open-mic-pr-")), "fixes.bundle");
  git(pg.repo, "bundle", "create", bundle, `refs/heads/${branch}`);
  const rt = (await acct.runta.runtimes.create(`open-mic-pr-${Date.now().toString(36)}`, { vcpus: 2, memoryMib: 2048, timeoutMs: 300_000 })) as unknown as RuntimeLike;
  try {
    await connectGithub(acct, rt.id, access).catch((err: Error) => {
      throw new Error(`Runta couldn't use GitHub for ${slugOfRepo(repo)}. Check the repo is still picked for Runta on GitHub, then try again.`, { cause: err });
    });
    await rt.files.upload(bundle, "/tmp/fixes.bundle");
    await putFile(rt, "/tmp/body.md", body);
    await putFile(rt, "/tmp/title.txt", title);
    const slug = slugOfRepo(repo);
    await mustSh(
      rt,
      `bash -lc 'git init -q /tmp/pr && cd /tmp/pr && git fetch -q /tmp/fixes.bundle refs/heads/${branch}:refs/heads/${branch} && git push -q https://github.com/${slug}.git ${branch}'`,
      180,
      "sending the fixes to GitHub",
    );
    const r = await mustSh(
      rt,
      `bash -lc 'gh pr create -R ${slug} --base ${access.default_branch} --head ${branch} --title "$(cat /tmp/title.txt)" --body-file /tmp/body.md'`,
      60,
      "opening the pull request",
    );
    const url = /https:\/\/github\.com\/\S+\/pull\/\d+/.exec(r)?.[0];
    if (!url) throw new Error("GitHub didn't say where the pull request is.");
    return url;
  } finally {
    await disconnectGithub(acct, rt.id);
    await rt.delete();
  }
}

/**
 * To the owners of the repo the user forked, from the user's own account: Runta's app works only where the owner installed
 * it. Without a login here, the page on GitHub where the user opens it themselves.
 */
export async function sendToOwners(pg: PlaygroundRef, pr: string | undefined): Promise<{ url: string; theirs: boolean }> {
  const target = readTarget(pg);
  if (!target?.fork_of) throw new Error("This repo is yours: there is no one else to send it to.");
  if (target.sent) return { url: target.sent, theirs: false };
  const { default_branch = "main" } = await repoFacts(target.fork_of);
  const branch = playgroundBranch(pg.name);
  const upstream = slugOfRepo(target.fork_of);
  if (!laptopGithubToken()) return { url: `https://github.com/${upstream}/compare/${default_branch}...${target.repo.owner}:${target.repo.name}:${branch}?expand=1`, theirs: true };
  // The same words as the one on their fork, without the link to their own watch page.
  const own = pr ? await gh<{ title: string; body: string | null }>("api", `repos/${slugOfRepo(target.repo)}/pulls/${numberOf(pr)}`).catch(() => undefined) : undefined;
  const text = own ? { title: own.title, body: withoutWatchLink(own.body ?? "") } : textOf(pg);
  const url = await create(upstream, `${target.repo.owner}:${branch}`, default_branch, text);
  writeTarget(pg, { ...target, sent: url });
  return { url, theirs: false };
}
/** The watch page's address holds a secret: whoever has it can open the run. */
export const withoutWatchLink = (body: string) =>
  body
    .split("\n")
    .filter((l) => !/[?&]t=[\w-]{10,}/.test(l))
    .join("\n");
