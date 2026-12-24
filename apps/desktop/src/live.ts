// The app's questions to the CLI, through its own commands (src-tauri/src/lib.rs): the repo's sessions, opening one,
// and everything the studio shows for it (packages/runner/src/app-bridge.ts, app-studio.ts). The app decides nothing.
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { AuditRecord, Picked } from "@open-mic/audit";
import type { WatchRun } from "@open-mic/core";
import type { Agent } from "./Home.tsx";
import { repoOfLink } from "./link.ts";
import { sampleKeys, sampleLeavePlan, sampleMachine, sampleRepos } from "./sample-machine.ts";
import type { Driver, Opened, SessionList } from "./sessions.ts";

/** Running as the desktop app (not a browser tab showing the sample). */
export const inApp = "__TAURI_INTERNALS__" in window;

/** One thing that is the user's to do (runner window-view.ts todos). */
export interface Todo {
  text: string;
  why?: string;
  /** "open-mic login", "open-mic keys": the app draws that form. "press c": the session is waiting on Runta. */
  command?: string;
  url?: string;
}

/** A key's form, as the CLI describes it (runner key-flows.ts FormStep, without its functions). */
export interface FormMeta {
  id: string;
  /** Why it is asked for: "Your agent runs on gpt-5, so it needs an OpenAI key". */
  title: string;
  steps: Array<{ label: string; detail: string; note?: string; link?: string }>;
  kept: string[];
  input: string;
  page?: string;
  checking: string;
}

/** How a session's pull request is opened, and the user's part in it (runta github-target.ts). */
export interface GithubStep {
  /** The agent's own repo, and whether the user can push to it. */
  repo: string;
  mine?: boolean;
  public: boolean;
  /** Where the pull request goes, once known; and what that was forked from. */
  target?: string;
  fork_of?: string;
  via?: "runta" | "login" | "none";
  ask?: "connect" | "add" | "fork";
  page?: string;
  login: boolean;
  wanted?: boolean;
  sent?: string;
}

interface StudioAnswer {
  playground?: string;
  where: "your laptop" | "the playground computer";
  run: WatchRun;
  todos: Todo[];
  forms: FormMeta[];
  confirm: boolean;
  github?: GithubStep;
  /** While an agent is being read: the files opened so far. */
  opened?: string[];
  /** The repo's audit as it is now. */
  audit?: AuditRecord;
  handoff?: string;
  problem?: string;
}

export interface Submitted {
  ok: boolean;
  saved?: string;
  refused?: string;
  notes?: string[];
  /** A page to open for the user. */
  open?: string;
}

const cliError = (err: unknown) =>
  String(err)
    .replace(/^.*open-mic: /s, "")
    .replace(/\x1b\[[0-9;]*m/g, "")
    .trim();

/** Hears the repo the website sent the user from: one that opened the app, and any that arrive while it is open. */
export function onArrival(hear: (repo: string) => void): () => void {
  const take = async () => {
    const repo = repoOfLink((await invoke<string | null>("take_link")) ?? "");
    if (repo) hear(repo);
  };
  void take();
  const listening = listen("link-arrived", () => void take());
  return () => void listening.then((stop) => stop());
}

export const pickRepo = () => invoke<string | null>("pick_repo");
export const initialRepo = () => invoke<string | null>("initial_repo").catch(() => null);
export const initialSession = () => invoke<string | null>("initial_session").catch(() => null);
export const openInBrowser = (url: string) => (inApp ? void invoke("open_in_browser", { url }).catch(() => undefined) : void window.open(url, "_blank", "noreferrer"));
export const listSessions = async (repo: string, driver: Driver) => JSON.parse(await invoke<string>("sessions", { repo, codex: driver === "codex" })) as SessionList;

/** The agents the app knows, each with its audit and sessions (runner app-agents.ts). */
export async function listAgents(): Promise<{ agents: Agent[]; notes: string[] }> {
  try {
    return JSON.parse(await invoke<string>("agents")) as { agents: Agent[]; notes: string[] };
  } catch (err) {
    throw new Error(cliError(err));
  }
}
/** An agent added from its folder, or from a GitHub link (which is downloaded first). */
export interface Added {
  folder: string;
  /** Whether open-mic.dev had an audit of it that is new here. */
  website: "brought" | "none" | "unreachable";
}
/** `site`: owner/name, when the user came from that repo's audit on open-mic.dev. */
export async function addAgent(what: ({ folder: string } | { link: string }) & { site?: string }): Promise<Added> {
  try {
    return JSON.parse(await invoke<string>("change_agents", { add: true, what: JSON.stringify(what) })) as Added;
  } catch (err) {
    throw new Error(cliError(err));
  }
}
/** The coding agent, to read the repo's agent, to answer a question about it, or to carry on from the website's audit. */
export async function openAudit(repo: string, driver: Driver, { question, pickUp = false }: { question?: string; pickUp?: boolean } = {}): Promise<Opened> {
  try {
    return JSON.parse(await invoke<string>("open_audit", { repo, question, pickUp, codex: driver === "codex" })) as Opened;
  } catch (err) {
    throw new Error(cliError(err));
  }
}

/** A session from the list, a new one on what was picked from the audit, or one just set up on Runta, on its computer `there`. */
export async function openSession(repo: string, which: { index: number } | { picks: Picked } | { there: string }, driver: Driver): Promise<Opened> {
  try {
    return JSON.parse(await invoke<string>("open_session", { repo, ...("picks" in which ? { picks: JSON.stringify(which.picks) } : which), codex: driver === "codex" })) as Opened;
  } catch (err) {
    throw new Error(cliError(err));
  }
}

export async function submitForm(repo: string, form: string, value?: string): Promise<Submitted> {
  if (!inApp) return { ok: false, refused: "This is a sample: nothing is connected." };
  try {
    return JSON.parse(await invoke<string>("submit", { repo, form, value })) as Submitted;
  } catch (err) {
    return { ok: false, refused: cliError(err) };
  }
}

export interface ReposAnswer {
  repos: Array<{ slug: string; private: boolean; pushed_at?: string }>;
  ask?: "login" | "connect";
  login?: FormMeta;
  more?: string;
  home: string;
}
/** The user's GitHub repos, or what is needed first to list them (runner app-github.ts). */
export async function listRepos(): Promise<ReposAnswer> {
  if (!inApp) return sampleRepos();
  try {
    return JSON.parse(await invoke<string>("repos")) as ReposAnswer;
  } catch (err) {
    throw new Error(cliError(err));
  }
}

export async function readDoc(repo: string, playground: string | undefined, id: string, watch?: string | null): Promise<string | undefined> {
  try {
    return (JSON.parse(await invoke<string>("doc", { repo, playground, id, watch })) as { text?: string }).text;
  } catch {
    return undefined;
  }
}

/** Saves the report as a PDF in Downloads. Answers why not, when it couldn't. */
export async function saveReport(repo: string, playground: string, watch?: string | null): Promise<string | undefined> {
  try {
    const got = JSON.parse(await invoke<string>("save_report", { repo, playground, watch })) as { ok: boolean; why?: string };
    return got.ok ? undefined : (got.why ?? "The PDF couldn't be saved.");
  } catch (err) {
    return cliError(err);
  }
}

/** One coding agent on this computer (runner app-machine.ts). */
interface AgentCheck {
  installed: boolean;
  version?: string;
  /** Why Open Mic isn't working inside it. */
  problem?: string;
}
/** Is this computer ready: the agents, Open Mic inside them, git. */
export interface Machine {
  version: string;
  claude: AgentCheck;
  codex: AgentCheck;
  git: boolean;
  ready: boolean;
}

/** Looks at this computer. `install` adds Open Mic to the agents again (the app does it by itself the first time). */
export async function checkMachine(install = false): Promise<Machine> {
  if (!inApp) return sampleMachine(install);
  try {
    return JSON.parse(await invoke<string>("machine", { install })) as Machine;
  } catch (err) {
    throw new Error(cliError(err));
  }
}

/** One key of the user's, as the CLI knows it (runner app-keys.ts KeptKey). Never its value. */
export interface KeptKey {
  id: string;
  name: string;
  what: string;
  here: boolean;
  runta: boolean;
  /** Sessions on Runta that can't continue without it. */
  used_by: string[];
  /** Where the key itself is canceled: removing it here doesn't. */
  page?: string;
  from_shell?: boolean;
}

export async function listKeys(): Promise<{ keys: KeptKey[]; problem?: string }> {
  if (!inApp) return sampleKeys();
  try {
    return JSON.parse(await invoke<string>("secrets")) as { keys: KeptKey[]; problem?: string };
  } catch (err) {
    throw new Error(cliError(err));
  }
}

/** Removes exactly these. Answers which went, and why any didn't. */
export async function removeKeys(ids: string[]): Promise<{ removed: string[]; failed: Record<string, string> }> {
  if (!inApp) return new Promise((done) => setTimeout(() => done({ removed: ids, failed: {} }), 900));
  try {
    return JSON.parse(await invoke<string>("secrets", { remove: ids.join(",") })) as { removed: string[]; failed: Record<string, string> };
  } catch (err) {
    throw new Error(cliError(err));
  }
}

/** One line of what ending something does (runner leave-lines.ts). */
export interface LeaveLine {
  kind: "delete" | "lost" | "unknown" | "remove" | "keep" | "bring" | "start";
  text: string;
}
export interface LeavePlan {
  already?: boolean;
  computers: number;
  lines: LeaveLine[];
}
export type LeaveWhat = "finish" | "shutdown";

/** What finishing a session, or shutting Open Mic down for the repo, would do. Changes nothing. */
export async function leavePlan(repo: string, what: LeaveWhat, playground?: string): Promise<LeavePlan> {
  if (!inApp) return sampleLeavePlan(what);
  try {
    return JSON.parse(await invoke<string>("leave", { repo, what, playground, yes: false })) as LeavePlan;
  } catch (err) {
    throw new Error(cliError(err));
  }
}

/** Does it. Answers what was done, one line each. */
export async function leaveNow(repo: string, what: LeaveWhat, playground?: string): Promise<string[]> {
  if (!inApp) return new Promise((done) => setTimeout(() => done(["This is the sample run: nothing was changed"]), 1400));
  try {
    return (JSON.parse(await invoke<string>("leave", { repo, what, playground, yes: true })) as { done: string[] }).done;
  } catch (err) {
    throw new Error(cliError(err));
  }
}

const POLL_MS = 2500;

/** The studio's facts for one session, asked again every couple of seconds; the last good answer stays while one fails. */
export function useStudio(repo: string, playground: string | undefined, since: number, movedAt: string | undefined, watch: string | null | undefined, on: boolean) {
  const [answer, setAnswer] = useState<StudioAnswer>();
  const [problem, setProblem] = useState<string>();
  const raw = useRef("");
  useEffect(() => {
    if (!on) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      try {
        const text = await invoke<string>("studio", { repo, playground, since, movedAt, watch });
        if (stopped) return;
        if (text !== raw.current) {
          setAnswer(JSON.parse(text) as StudioAnswer);
          raw.current = text; // only once it reads: a broken answer must not pass as seen
        }
        setProblem(undefined);
      } catch (err) {
        if (!stopped) setProblem(cliError(err));
      }
      if (!stopped) timer = setTimeout(ask, POLL_MS);
    };
    void ask();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [repo, playground, since, movedAt, watch, on]);
  return { answer, problem: problem ?? answer?.problem };
}

/** Links in what the agent and the documents write open in the person's browser, not in the app's own window. */
export function linksOpenOutside() {
  if (!inApp) return;
  document.addEventListener("click", (e) => {
    const a = (e.target as HTMLElement).closest?.("a[href^='http']") as HTMLAnchorElement | null;
    if (!a) return;
    e.preventDefault();
    openInBrowser(a.href);
  });
}
