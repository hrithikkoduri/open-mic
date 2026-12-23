// Leaving (SPEC §5.11). Two commands, both safe to type in the window's Commands tab:
//   open-mic logoff     closes the window on this machine; everything on Runta keeps running. `open-mic` comes back to it.
//   open-mic shutdown   ends it all: deletes this repo's computers on Runta (any run in progress dies with them), the keys
//                  and sign-in Open Mic stored, and the window.
// Only this repo's own computers are ever deleted, found by their exact names. Stored keys are shared by every repo's
// playgrounds, so they go only when no other playground is left in the account.
import { execFileSync } from "node:child_process";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { activityFile, handoffFile, keySecretName, moveFile, playgroundBranch } from "@open-mic/core";
import {
  account,
  credentialsPath,
  GITHUB_BASIC_SECRET,
  GITHUB_TOKEN_SECRET,
  parseComputerName,
  playgroundRepoPath,
  repoHash,
  repoSlug,
  RUNTA_TOKEN_SECRET,
  sh,
  type Account,
  type RuntimeLike,
} from "@open-mic/runta";
import { registeredKey, sshKeyFile } from "./ssh-access.ts";
import { bold, dim, ok } from "./style.ts";
import { openMicTmux, farewellFile, windowSession } from "./window.ts";

function sessionOpen(session: string): boolean {
  try {
    openMicTmux("has-session", "-t", session);
    return true;
  } catch {
    return false;
  }
}
const whereIs = (session: string) => {
  try {
    return openMicTmux("show", "-t", session, "-v", "@open_mic_where");
  } catch {
    return "";
  }
};

export const LOGGED_OFF = [`  ${ok("Logged off. The run keeps going on Runta.")}`, `  Come back: run ${bold("open-mic")} in this folder. End everything: ${bold("open-mic shutdown")}.`, ""].join("\n");

export function logoff(repo: string) {
  const session = windowSession(repo);
  if (!sessionOpen(session)) return console.log(`\n  No Open Mic window is open for this repo. Run ${bold("open-mic")} to open it.\n`);
  if (whereIs(session) !== "the playground computer") {
    console.log(`\n  Nothing runs on Runta yet: Claude Code is still on this machine, and closing the window would stop it.`);
    console.log(`  Log off once the run has moved to the playground computer (the Run view says when). To end everything: ${bold("open-mic shutdown")}.\n`);
    process.exitCode = 1;
    return;
  }
  writeFileSync(farewellFile(session), LOGGED_OFF);
  openMicTmux("kill-session", "-t", session); // the remote tmux keeps Claude Code and the rounds alive
}

export interface ShutdownFacts {
  /** This repo's computers still on Runta. */
  computers: Array<{ name: string; role: "agent" | "playground"; playground: string }>;
  /** Commits on a playground's branch that only its playground computer holds. */
  unpushed: Array<{ playground: string; commits: number }>;
  /** Playgrounds whose computer couldn't be asked (Runta shut it down): it may hold fixes that aren't pushed. */
  unchecked?: string[];
  /** Open Mic computers of other repos: while any exist, the stored keys stay. */
  otherComputers: number;
  secrets: string[];
  sshKey: boolean;
  signedIn: boolean;
  window: boolean;
}

/** What shutdown is about to remove, for the user to read before saying yes. */
export function shutdownSummary(f: ShutdownFacts): string[] {
  const lines = ["This ends Open Mic for this repo:", ""];
  if (f.computers.length) for (const c of f.computers) lines.push(`  delete   the ${c.role} computer for ${c.playground} (${c.name}), and any run in progress on it`);
  else lines.push("  (no computers of this repo are on Runta)");
  for (const p of f.unchecked ?? []) lines.push(`  UNKNOWN  whether ${p} has fixes that exist only on its playground computer: Runta shut it down. To check first, run open-mic and pick ${p}`);
  for (const u of f.unpushed) lines.push(`  LOST     ${u.commits} commit${u.commits === 1 ? "" : "s"} of fixes for ${u.playground} that exist only on its playground computer (not pushed)`);
  if (f.computers.some((c) => c.role === "playground")) lines.push("  LOST     the recorded test conversations kept on the playground computer");
  if (f.otherComputers) lines.push(`  keep     the stored keys and your Runta sign-in: ${f.otherComputers} computer${f.otherComputers === 1 ? "" : "s"} of another repo's playground still use them`);
  else {
    for (const s of f.secrets) lines.push(`  remove   the Runta secret ${s}`);
    if (f.sshKey) lines.push("  remove   Open Mic's own SSH key (here and in your Runta account)");
    if (f.signedIn) lines.push("  remove   your Runta sign-in on this machine");
  }
  if (f.window) lines.push("  close    the Open Mic window");
  lines.push("", "  keep     your repo: the plan, the audit, and everything already pushed (the pull request)");
  return lines;
}

/** Every state a computer of ours can be in, shut down included: Runta still keeps (and bills the disk of) those. */
const ANY_STATE = ["running", "suspended", "paused", "creating", "shutdown"];

async function find(acct: Account, repo: string) {
  // This repo's computers by the two parts of their name that say whose they are (the folder's name and the repo's
  // hash), so a playground whose folder is gone from .open-mic/ is found too. Both must match: another clone of the same
  // repo has the same hash, and its computers are not this one's to delete.
  const hash = repoHash(repo);
  const slug = repoSlug(repo);
  const all = await acct.runta.runtimes.list(ANY_STATE);
  const mine = (name: string) => {
    const parts = parseComputerName(name);
    return parts?.repo_hash === hash && parts.repo_slug === slug ? parts : undefined;
  };
  const computers = all.flatMap((rt) => {
    const parts = mine(rt.name);
    return parts ? [{ rt: rt as unknown as RuntimeLike & { cachedInfo: { status: string }; resume(): Promise<void> }, name: rt.name, role: parts.role, playground: parts.playground }] : [];
  });
  const otherComputers = all.filter((rt) => parseComputerName(rt.name) && !mine(rt.name)).length;
  const unpushed: ShutdownFacts["unpushed"] = [];
  const unchecked: string[] = [];
  for (const c of computers.filter((c) => c.role === "playground")) {
    const state = String(c.rt.cachedInfo.status);
    if (state === "shutdown" || state === "creating") {
      unchecked.push(c.playground); // booting it only to look would cost credit and a minute: say so instead
      continue;
    }
    if (state === "suspended" || state === "paused") await c.rt.resume().catch(() => undefined);
    // Commits on the playground's branch that are on no remote and on no other branch (the other branches came from the
    // laptop with the repo, so a repo without a remote doesn't count its whole history as lost: 498 commits, 2026-12-22).
    const branch = `refs/heads/${playgroundBranch(c.playground)}`;
    const r = await sh(c.rt, `git -C ${playgroundRepoPath(repo)} rev-list --count ${branch} --not --remotes --exclude=${branch} --branches`, 30).catch(() => undefined);
    const commits = Number(r?.out.trim());
    if (r?.code !== 0) unchecked.push(c.playground);
    else if (commits > 0) unpushed.push({ playground: c.playground, commits });
  }
  const names = new Set([GITHUB_TOKEN_SECRET, GITHUB_BASIC_SECRET, RUNTA_TOKEN_SECRET]);
  const secrets = (await acct.runta.secrets.list()).map((s) => s.displayName).filter((n) => names.has(n) || n.startsWith(keySecretName("")));
  return { computers, otherComputers, unpushed, unchecked, secrets };
}

type Found = Awaited<ReturnType<typeof find>>;

/** What a shutdown of this repo would remove, read from Runta and this machine. Changes nothing. */
export async function shutdownFacts(repo: string): Promise<{ acct?: Account; found: Found; facts: ShutdownFacts }> {
  let acct: Account | undefined;
  try {
    acct = account();
  } catch {
    acct = undefined; // not signed in: nothing of theirs is on Runta that we could reach
  }
  const found: Found = acct ? await find(acct, repo) : { computers: [], otherComputers: 0, unpushed: [], unchecked: [], secrets: [] };
  const facts: ShutdownFacts = { ...found, sshKey: existsSync(sshKeyFile()), signedIn: Boolean(acct) && existsSync(credentialsPath()), window: sessionOpen(windowSession(repo)) };
  return { acct, found, facts };
}

/** Does it: deletes exactly the computers `found` lists, then the stored keys and sign-in when no other repo uses them. Returns what was done. */
export async function shutDown(repo: string, acct: Account | undefined, found: Found, facts: ShutdownFacts): Promise<string[]> {
  const done: string[] = [];
  for (const c of found.computers) {
    await c.rt.delete();
    done.push(`Deleted the ${c.role} computer for ${c.playground}`);
  }
  if (acct && !found.otherComputers) {
    for (const s of found.secrets) await acct.runta.secrets.delete(s);
    if (found.secrets.length) done.push(`Removed ${found.secrets.length} stored secret${found.secrets.length === 1 ? "" : "s"} from Runta`);
    if (facts.sshKey) {
      const mine = await registeredKey(acct.rest);
      if (mine) await acct.rest.api("DELETE", `/v2/ssh-keys/${mine.id}`);
      rmSync(sshKeyFile(), { force: true });
      rmSync(`${sshKeyFile()}.pub`, { force: true });
      done.push("Removed Open Mic's SSH key");
    }
    if (facts.signedIn) {
      rmSync(credentialsPath(), { force: true });
      done.push("Signed out of Runta on this machine");
    }
  }
  for (const file of [handoffFile(repo), activityFile(repo), moveFile(repo)]) rmSync(file, { force: true });
  return done;
}

export async function shutdown(repo: string, yes: boolean) {
  const session = windowSession(repo);
  console.log(dim("\n  Looking at what is running…"));
  const { acct, found, facts } = await shutdownFacts(repo);
  console.log(
    `\n${shutdownSummary(facts)
      .map((l) => `  ${l}`)
      .join("\n")}\n`,
  );
  if (!yes) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = (await rl.question(`  Type ${bold("shutdown")} to go ahead, anything else to leave it all as it is: `)).trim().toLowerCase();
    rl.close();
    if (answer !== "shutdown") return console.log("\n  Nothing was changed.\n");
  }
  const done = await shutDown(repo, acct, found, facts);
  const farewell = [...done.map((d) => `  ${ok(d)}`), `  ${ok("Open Mic is shut down for this repo.")}`, `  Start again any time: run ${bold("open-mic")} in this folder.`, ""].join("\n");
  if (!facts.window) return console.log(`\n${farewell}`);
  // Typed inside the window, this process dies with it: the terminal that opened the window prints the result.
  writeFileSync(farewellFile(session), farewell);
  try {
    execFileSync("tmux", ["display", "-p", "#{session_name}"], { stdio: "ignore" });
  } catch {
    console.log(`\n${farewell}`); // typed from another terminal: say it here too
  }
  openMicTmux("kill-session", "-t", session);
}
