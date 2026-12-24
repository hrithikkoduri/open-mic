// The app's questions to the CLI, through its own commands (src-tauri/src/lib.rs): the repo's sessions, opening one,
// and everything the studio shows for it (packages/runner/src/app-bridge.ts, app-studio.ts). The app decides nothing.
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { AuditRecord } from "@open-mic/audit";
import type { WatchRun } from "@open-mic/core";
import type { Agent } from "./Home.tsx";
import { sampleLeavePlan, sampleMachine } from "./sample-machine.ts";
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
  title: string;
  about: string;
  steps: Array<{ label: string; detail: string; note?: string; link?: string }>;
  kept: string[];
  input: string;
  page?: string;
  checking: string;
}

interface StudioAnswer {
  playground?: string;
  where: "your laptop" | "the playground computer";
  run: WatchRun;
  todos: Todo[];
  forms: FormMeta[];
  confirm: boolean;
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
}

const cliError = (err: unknown) =>
  String(err)
    .replace(/^.*open-mic: /s, "")
    .replace(/\x1b\[[0-9;]*m/g, "")
    .trim();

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
/** Adds an agent from its folder, or from a GitHub link (which is downloaded first). Answers its folder. */
export async function addAgent(what: { folder: string } | { link: string }): Promise<string> {
  try {
    return (JSON.parse(await invoke<string>("change_agents", { add: true, what: JSON.stringify(what) })) as { folder: string }).folder;
  } catch (err) {
    throw new Error(cliError(err));
  }
}
/** The coding agent, to read the repo's agent, or to answer a question about it. */
export async function openAudit(repo: string, driver: Driver, question?: string): Promise<Opened> {
  try {
    return JSON.parse(await invoke<string>("open_audit", { repo, question, codex: driver === "codex" })) as Opened;
  } catch (err) {
    throw new Error(cliError(err));
  }
}

/** A session from the list, a new one on a finding of the audit, or one just set up on Runta, on its computer `there`. */
export async function openSession(repo: string, which: { index: number } | { finding: number } | { there: string }, driver: Driver): Promise<Opened> {
  try {
    return JSON.parse(await invoke<string>("open_session", { repo, ...which, codex: driver === "codex" })) as Opened;
  } catch (err) {
    throw new Error(cliError(err));
  }
}

export async function submitForm(repo: string, form: string, value?: string): Promise<Submitted> {
  try {
    return JSON.parse(await invoke<string>("submit", { repo, form, value })) as Submitted;
  } catch (err) {
    return { ok: false, refused: cliError(err) };
  }
}

export async function readDoc(repo: string, playground: string | undefined, id: string, watch?: string | null): Promise<string | undefined> {
  try {
    return (JSON.parse(await invoke<string>("doc", { repo, playground, id, watch })) as { text?: string }).text;
  } catch {
    return undefined;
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
