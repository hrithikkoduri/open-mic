// What the setup screen and the Leave sheets show in a browser tab, where there is no CLI to ask (the sample run).
// ?setup=missing shows a computer with no coding agent and no git; ?setup=adding one where Open Mic is being added.
import type { LeavePlan, LeaveWhat, Machine } from "./live.ts";

const wait = <T>(value: T, ms: number) => new Promise<T>((done) => setTimeout(() => done(value), ms));

export function sampleMachine(install: boolean): Promise<Machine> {
  const want = new URLSearchParams(window.location.search).get("setup");
  const ready: Machine = { version: "0.1.82", claude: { installed: true, version: "2.1.352 (Claude Code)" }, codex: { installed: false }, git: true, ready: true };
  if (want === "missing") return wait({ ...ready, claude: { installed: false }, git: false, ready: false }, 700);
  if (want === "adding" && !install)
    return wait({ ...ready, claude: { installed: true, version: "2.1.352 (Claude Code)", problem: "the Open Mic plugin isn't installed in Claude Code" }, ready: false }, 700);
  return wait(ready, install ? 1800 : 700);
}

export function sampleLeavePlan(what: LeaveWhat): Promise<LeavePlan> {
  if (what === "finish")
    return wait(
      {
        computers: 2,
        lines: [
          { kind: "bring", text: "The plan, every round's results, the report and the branch of fixes" },
          { kind: "delete", text: "The playground computer on Runta" },
          { kind: "delete", text: "The agent computer on Runta" },
          { kind: "keep", text: "Its folder in your repo (.open-mic/booking-safety/). The session is listed as finished" },
        ],
      },
      900,
    );
  return wait(
    {
      computers: 4,
      lines: [
        { kind: "delete", text: "The playground computer for booking-safety, and any run in progress on it" },
        { kind: "delete", text: "The agent computer for booking-safety, and any run in progress on it" },
        { kind: "delete", text: "The playground computer for wrong-alert, and any run in progress on it" },
        { kind: "delete", text: "The agent computer for wrong-alert, and any run in progress on it" },
        {
          kind: "unknown",
          text: "wrong-alert may have fixes that exist only on its playground computer. Runta shut it down, so this can't be checked without starting it: open wrong-alert first to be sure",
        },
        { kind: "lost", text: "2 commits of fixes for booking-safety that exist only on its playground computer" },
        { kind: "lost", text: "The recorded test conversations kept on the playground computer" },
        { kind: "remove", text: "3 keys Open Mic stored in your Runta account" },
        { kind: "remove", text: "Open Mic's own SSH key, here and in your Runta account" },
        { kind: "remove", text: "Your Runta sign-in here" },
        { kind: "keep", text: "Your repo: the plan, the audit, and everything already pushed" },
      ],
    },
    900,
  );
}
