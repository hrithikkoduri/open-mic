// open-mic finish <playground>: set a finished playground aside (BACKLOG 4). Its work comes home to the laptop first:
// .open-mic/<name>/ from the playground computer (plan, rounds, verdicts, report) and its branch of fixes as a git bundle.
// Then both its computers are deleted, finished.json marks the folder, and the repo is free for a new session. The
// picker lists it as finished, with its report.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { finishedFile, type Finished, PlaygroundState, playgroundBranch, playgroundDir, type PlaygroundRef, reportTextPath, stateDir } from "@open-mic/core";
import { account, bootIfShutDown, computerName, playgroundRepoPath, sh, type Account, type RuntimeLike } from "@open-mic/runta";
import { bold, dim, ok } from "./style.ts";

type Live = RuntimeLike & {
  name: string;
  cachedInfo: { status: string };
  boot(): Promise<void>;
  resume(): Promise<void>;
  files: RuntimeLike["files"] & { download(src: string, dst: string): Promise<void> };
};

async function computersOf(acct: Account, pg: PlaygroundRef) {
  const all = (await acct.runta.runtimes.list(["running", "suspended", "paused", "creating", "shutdown"])) as unknown as Live[];
  return { playground: all.find((r) => r.name === computerName("playground", pg)), agent: all.find((r) => r.name === computerName("agent", pg)) };
}

/** What finish records, from the playground's state and report on the laptop (after they came home). */
export function finishedRecord(pg: PlaygroundRef, branch: string | undefined, now = new Date()): Finished {
  let rounds = 0;
  let core_pass_rate: number | undefined;
  try {
    const state = PlaygroundState.parse(JSON.parse(readFileSync(join(stateDir(pg), "state.json"), "utf8")));
    rounds = state.rounds.length;
    core_pass_rate = state.rounds.at(-1)?.core_pass_rate ?? undefined;
  } catch {
    // no rounds ran
  }
  const report = existsSync(join(playgroundDir(pg), "report.md"));
  return { finished_at: now.toISOString(), rounds, ...(core_pass_rate !== undefined && { core_pass_rate }), ...(branch && { branch }), report };
}

/** .open-mic/<name>/ from the playground computer, over the laptop's copy (the computer's is the newer one). */
async function bringWorkHome(rt: Live, pg: PlaygroundRef) {
  const remote = `${playgroundRepoPath(pg.repo)}/.open-mic/${pg.name}`;
  const tgz = `/tmp/open-mic-finish-${pg.name}.tgz`;
  const r = await sh(rt, `test -d ${remote} && tar -czf ${tgz} -C ${remote} .`, 120);
  if (r.code !== 0) return false;
  const local = join(mkdtempSync(join(tmpdir(), "open-mic-finish-")), "work.tgz");
  await rt.files.download(tgz, local);
  execFileSync("tar", ["-xzf", local, "-C", playgroundDir(pg)]);
  return true;
}

/**
 * The branch of fixes, as a git bundle, fetched into the laptop repo. Never overwrites a local branch with other history:
 * then it lands beside it as <branch>-finished. Undefined: the playground computer has no such branch.
 */
async function bringBranchHome(rt: Live, pg: PlaygroundRef): Promise<string | undefined> {
  const branch = playgroundBranch(pg.name);
  const bundle = `/tmp/open-mic-finish-${pg.name}.bundle`;
  const r = await sh(rt, `git -C ${playgroundRepoPath(pg.repo)} bundle create ${bundle} refs/heads/${branch}`, 120);
  if (r.code !== 0) return undefined;
  const local = join(mkdtempSync(join(tmpdir(), "open-mic-finish-")), "branch.bundle");
  await rt.files.download(bundle, local);
  const git = (...args: string[]) => execFileSync("git", args, { cwd: pg.repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  try {
    git("fetch", local, `refs/heads/${branch}:refs/heads/${branch}`); // new, or a fast-forward of the laptop's
    return branch;
  } catch {
    git("fetch", "--force", local, `refs/heads/${branch}:refs/heads/${branch}-finished`);
    return `${branch}-finished`;
  }
}

export interface FinishPlan {
  pg: PlaygroundRef;
  acct: Account;
  playground?: Live;
  agent?: Live;
  /** Runta shut the playground computer down: it is started first, to bring the work home. */
  startsFirst: boolean;
}

/** What finishing `name` would do, read from Runta. Changes nothing. Undefined: it is already finished. */
export async function finishPlan(repo: string, name: string): Promise<FinishPlan | undefined> {
  const pg = { repo, name };
  if (!existsSync(playgroundDir(pg))) throw new Error(`this repo has no playground called ${name}`);
  if (existsSync(finishedFile(pg))) return undefined;
  const acct = account();
  const { playground, agent } = await computersOf(acct, pg);
  return { pg, acct, playground, agent, startsFirst: Boolean(playground) && String(playground!.cachedInfo.status) === "shutdown" };
}

/** Does it: the work and the branch come home, then both computers are deleted and the folder is marked finished. */
export async function finishNow(plan: FinishPlan, say: (line: string) => void = () => {}): Promise<Finished> {
  const { pg, acct, playground, agent } = plan;
  let branch: string | undefined;
  if (playground) {
    const state = String(playground.cachedInfo.status);
    if (state === "shutdown") await bootIfShutDown(acct, playground);
    else if (state === "suspended" || state === "paused") await playground.resume();
    if (await bringWorkHome(playground, pg)) say(`Brought its work home to .open-mic/${pg.name}/`);
    branch = await bringBranchHome(playground, pg);
    if (branch) say(`Brought its fixes home on the branch ${branch}`);
  }
  const record = finishedRecord(pg, branch);
  writeFileSync(finishedFile(pg), JSON.stringify(record, null, 2) + "\n");
  for (const rt of [playground, agent]) if (rt) await rt.delete();
  if (playground || agent) say("Deleted its computers on Runta");
  return record;
}

export async function finish(repo: string, name: string | undefined, yes: boolean) {
  if (!name) throw new Error("usage: open-mic finish <playground>");
  console.log(dim("\n  Looking for its computers…"));
  const plan = await finishPlan(repo, name);
  if (!plan) return console.log(`\n  ${name} is already finished. Its report: ${bold(reportTextPath(name))}\n`);
  const { playground, agent } = plan;
  const lines = [`This sets ${bold(name)} aside:`, ""];
  if (playground) lines.push("  bring home  its plan, rounds, verdicts and report, and its branch of fixes, from the playground computer");
  if (plan.startsFirst) lines.push("  start       the playground computer first (Runta shut it down): about a minute of Runta credit");
  for (const [rt, role] of [
    [playground, "playground"],
    [agent, "agent"],
  ] as const)
    if (rt) lines.push(`  delete      the ${role} computer (${rt.name})`);
  if (!playground && !agent) lines.push("  (no computers on Runta: only the laptop's folder is marked finished)");
  lines.push(`  keep        .open-mic/${name}/ on this laptop; the picker lists it as finished`, "");
  console.log(lines.map((l) => `  ${l}`).join("\n"));
  if (!yes) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = (await rl.question(`  Type ${bold("finish")} to go ahead, anything else to leave it as it is: `)).trim().toLowerCase();
    rl.close();
    if (answer !== "finish") return console.log("\n  Nothing was changed.\n");
  }
  const record = await finishNow(plan, (line) => console.log(ok(line)));
  console.log(`  ${ok(`${name} is finished.`)} ${record.report ? `Its report: ${bold(reportTextPath(name))}. ` : ""}Start something new: run ${bold("open-mic")} in this folder.\n`);
}
