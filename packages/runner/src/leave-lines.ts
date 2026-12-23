// What ending something would do, one line per thing: the same list for the terminal (open-mic finish, open-mic
// shutdown) and the desktop app's confirmation (app-leave.ts), so the two never promise different things.
import type { FinishPlan } from "./finish.ts";
import type { ShutdownFacts } from "./leave.ts";

export interface LeaveLine {
  kind: "delete" | "lost" | "unknown" | "remove" | "keep" | "bring" | "start";
  text: string;
  /** Exact names (computers, secrets), for the terminal. */
  names?: string;
}

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** What finishing one session does. */
export function finishLines(plan: FinishPlan): LeaveLine[] {
  const lines: LeaveLine[] = [];
  if (plan.startsFirst) lines.push({ kind: "start", text: "The playground computer is started first, to fetch the work (about a minute of Runta credit)" });
  if (plan.playground) lines.push({ kind: "bring", text: "The plan, every round's results, the report and the branch of fixes" });
  if (plan.playground) lines.push({ kind: "delete", text: "The playground computer on Runta", names: plan.playground.name });
  if (plan.agent) lines.push({ kind: "delete", text: "The agent computer on Runta", names: plan.agent.name });
  if (!plan.playground && !plan.agent) lines.push({ kind: "keep", text: "Nothing of it is on Runta: the session is only marked finished" });
  lines.push({ kind: "keep", text: `Its folder in your repo (.open-mic/${plan.pg.name}/). The session is listed as finished` });
  return lines;
}

/** What shutting Open Mic down for the repo does. */
export function shutdownLines(f: ShutdownFacts): LeaveLine[] {
  const lines: LeaveLine[] = f.computers.map((c) => ({ kind: "delete", text: `The ${c.role} computer for ${c.playground}, and any run in progress on it`, names: c.name }));
  for (const p of f.unchecked ?? [])
    lines.push({
      kind: "unknown",
      text: `${p} may have fixes that exist only on its playground computer. Runta shut it down, so this can't be checked without starting it: open ${p} first to be sure`,
    });
  for (const u of f.unpushed) lines.push({ kind: "lost", text: `${many(u.commits, "commit")} of fixes for ${u.playground} that exist only on its playground computer` });
  if (f.computers.some((c) => c.role === "playground")) lines.push({ kind: "lost", text: "The recorded test conversations kept on the playground computer" });
  if (f.otherComputers) lines.push({ kind: "keep", text: `Your stored keys and Runta sign-in: another repo still uses them (${many(f.otherComputers, "computer")})` });
  else {
    if (f.secrets.length) lines.push({ kind: "remove", text: `${many(f.secrets.length, "secret")} Open Mic stored in your Runta account`, names: f.secrets.join(", ") });
    if (f.sshKey) lines.push({ kind: "remove", text: "Open Mic's own SSH key, here and in your Runta account" });
    if (f.signedIn) lines.push({ kind: "remove", text: "Your Runta sign-in on this computer" });
  }
  lines.push({ kind: "keep", text: "Your repo: the plan, the audit, and everything already pushed" });
  return lines;
}

/** The list as the terminal prints it. What can't be got back is in capitals. */
export const printed = (lines: LeaveLine[]) =>
  lines.map((l) => `  ${(l.kind === "lost" || l.kind === "unknown" ? l.kind.toUpperCase() : l.kind).padEnd(8)} ${l.text}${l.names ? ` (${l.names})` : ""}`);
