// What the setup screen and the Leave sheets show in a browser tab, where there is no CLI to ask (the sample run).
// ?setup=missing shows a computer with no coding agent and no git; ?setup=adding one where Open Mic is being added.
import type { KeptKey, LeavePlan, LeaveWhat, Machine, ReposAnswer } from "./live.ts";

const wait = <T>(value: T, ms: number) => new Promise<T>((done) => setTimeout(() => done(value), ms));

export function sampleMachine(install: boolean): Promise<Machine> {
  const want = new URLSearchParams(window.location.search).get("setup");
  const ready: Machine = { version: "0.1.84", claude: { installed: true, version: "2.1.352 (Claude Code)" }, codex: { installed: false }, git: true, ready: true };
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

/** The Keys view in a browser tab: `?keys=none|offline` shows its other states. */
export async function sampleKeys(): Promise<{ keys: KeptKey[]; problem?: string }> {
  await new Promise((r) => setTimeout(r, 500));
  const state = new URLSearchParams(window.location.search).get("keys");
  if (state === "none") return { keys: [] };
  const runta = { id: "runta", name: "Runta", what: "Runs your tests", here: true, runta: true, used_by: ["booking-safety", "refund-rules"], page: "https://dashboard.runta.com/login" };
  const ssh = { id: "ssh", name: "SSH key", what: "Connects this Mac to Runta", here: true, runta: true, used_by: [] };
  if (state === "offline") return { keys: [{ ...runta, runta: false, used_by: [] }, ssh], problem: "Couldn't list the keys in your Runta account (fetch failed)." };
  return {
    keys: [
      runta,
      { id: "key:openai", name: "OpenAI", what: "Your agent's model", here: false, runta: true, used_by: ["booking-safety"], page: "https://platform.openai.com/api-keys" },
      { id: "key:deepseek", name: "DeepSeek", what: "Your agent's model", here: false, runta: true, used_by: [], page: "https://platform.deepseek.com/api_keys" },
      { id: "github", name: "GitHub", what: "Opens your pull request", here: false, runta: true, used_by: ["booking-safety"] },
      ssh,
    ],
  };
}

/** The repo list in a browser tab: `?repos=connect` shows it before GitHub is connected. */
export async function sampleRepos(): Promise<ReposAnswer> {
  await new Promise((r) => setTimeout(r, 400));
  if (new URLSearchParams(window.location.search).get("repos") === "connect") return { repos: [], ask: "connect", home: "~" };
  const at = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  const repo = (slug: string, days: number, isPrivate = false) => ({ slug, pushed_at: at(days), private: isPrivate });
  return {
    home: "~",
    more: "https://github.com/settings/installations",
    repos: [
      repo("you/mini-swe-agent", 0),
      repo("you/airline-agent", 9),
      repo("your-company/support-agent", 16, true),
      repo("your-company/billing-agent-with-a-rather-long-name", 30, true),
      repo("you/research-agent", 80),
      repo("you/notes", 700),
    ],
  };
}
