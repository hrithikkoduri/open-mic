// The runner's line to the agent computer: each call runs `open-mic-harness <op>` there through Runta exec.
// Big requests (an LLM call carrying a whole conversation) go in on stdin.
import type { AgentConfig, FromAdapter, ServiceCall, Task, UsageEvent } from "@open-mic/core";
import type { ReplayResult as ReplayedCall, SandboxUse, WasteConversation, WasteReport } from "@open-mic/harness";
import { beforePair, BeforePairFailure } from "./before-pair.ts";
import { restoreFresh, savedCheckpoint, type Restorable } from "./checkpoint-reset.ts";
import { HARNESS_PATH, HARNESS_SOCKET } from "./agent-computer.ts";
import { PROXY_LOG, proxyLogToEvents, TRUST_ENV } from "./counting-proxy.ts";
import { processLogs } from "./process-logs.ts";
import { tokenSavingPolicy } from "./network.ts";
import type { RuntimeLike } from "./shell.ts";

async function call<T>(rt: RuntimeLike, op: string, body?: object): Promise<T> {
  const r = await rt.exec(["node", HARNESS_PATH, op, ...(body ? ["-"] : []), "--socket", HARNESS_SOCKET], { timeoutSecs: 1900, ...(body && { stdin: JSON.stringify(body) }) });
  let reply: Record<string, unknown>;
  try {
    reply = JSON.parse(r.stdoutText || "{}");
  } catch {
    throw new Error(`harness ${op}: unreadable reply: ${(r.stdoutText || r.stderrText).slice(0, 300)}`);
  }
  if (!reply.ok) throw new Error(`harness ${op}: ${String(reply.error ?? r.stderrText).slice(0, 500)}`);
  return reply as T;
}

/** PATCH /v2/runtimes/{id}: Runta's token saving isn't in the SDK. */
type PatchRuntime = (id: string, body: object) => Promise<unknown>;

/** reset: checkpoint: the agent computer as setup saved it, in a fresh computer (checkpoint-reset.ts). */
export async function restoreForPair(rt: RuntimeLike, patchRuntime?: PatchRuntime): Promise<RuntimeLike> {
  const saved = savedCheckpoint();
  if (!saved) throw new BeforePairFailure("reset is checkpoint, but no checkpoint was saved: run setup_agent_computer again");
  if (!patchRuntime) throw new BeforePairFailure("this link can't put the network lock back after a restore");
  return restoreFresh(rt as Restorable, saved, patchRuntime);
}

/** hosts: the LLM hosts the agent computer may reach (its network lock), for reopening after a budget cut-off. */
export function harnessLink(rt: RuntimeLike, config: AgentConfig, patchRuntime?: PatchRuntime, hosts?: string[]) {
  return {
    /** Send the agent's saved LLM requests again, as they were (the token-saving check's measurement). */
    replay: async (ids: string[]) => (await call<{ results: ReplayedCall[] }>(rt, "replay", { ids })).results,
    /** The token waste in the agent's saved requests, read on the agent computer (waste.ts). */
    waste: async (conversations: WasteConversation[]) => (await call<{ report: WasteReport }>(rt, "waste", { conversations })).report,
    /** Runta's token saving on or off for the agent computer (the token-saving check). */
    setTokenSaving: async (on: boolean) => {
      if (!patchRuntime) throw new Error("this link can't change token saving");
      await patchRuntime(rt.id, { llm_token_saving_policy: tokenSavingPolicy(on) });
      await new Promise((r) => setTimeout(r, 6000)); // rule changes take a few seconds to apply
    },
    beforePair: async (task: Pick<Task, "id" | "prepare">) => {
      if (config.reset.mode !== "checkpoint") return beforePair(rt, config, task);
      rt = await restoreForPair(rt, patchRuntime); // every call below now reaches the fresh computer
      return [{ what: "reset", detail: "restored the agent computer from its checkpoint" }, ...(await beforePair(rt, config, task))];
    },
    /** Budget spent: the agent computer may reach nothing, its LLM hosts included (SPEC §5.5). */
    cutOff: async () => {
      await rt.egress.setPolicy({ mode: "allowlist", allowedHosts: [], deniedHosts: [] });
    },
    /** The budget was raised after a cut-off: the network lock as setup left it (its key rules never changed). */
    reopen: async () => {
      if (!hosts?.length) throw new Error("this link doesn't know the agent computer's LLM hosts");
      await rt.egress.setPolicy({ mode: "allowlist", allowedHosts: hosts, deniedHosts: [] });
      await new Promise((r) => setTimeout(r, 6000)); // rule changes take a few seconds to apply
    },
    clock: async () => Number((await rt.exec(["date", "+%s%3N"])).stdoutText.trim()),
    start: async (taskId: string) => (await call<{ conversation_id: string }>(rt, "start", { task_id: taskId })).conversation_id,
    send: async (conversationId: string, text: string, timeoutS: number) =>
      (await call<{ turn: { messages: FromAdapter[]; ended: string } }>(rt, "send", { conversation_id: conversationId, text, timeout_s: timeoutS })).turn,
    stop: async (conversationId: string) => {
      const r = await call<{ stopped: { stderr_tail: string }; service_calls: Array<ServiceCall & { provider_request_id?: string }> }>(rt, "stop", { conversation_id: conversationId });
      return { stderr_tail: r.stopped.stderr_tail, service_calls: r.service_calls };
    },
    llm: async (request: {
      model: string;
      instructions: string;
      input: Array<{ role: "user" | "assistant"; content: string }>;
      max_output_tokens?: number;
      schema?: { name: string; schema: Record<string, unknown> };
    }) => (await call<{ result: { text: string; provider_request_id?: string } }>(rt, "llm", request)).result,
    processLogs: (fromMs: number, toMs: number) => processLogs(rt, fromMs, toMs),
    sandboxesDone: async (fromMs: number) => {
      if (config.sandbox.mode !== "runta") return [];
      const r = await rt.exec(["node", HARNESS_PATH, "sandboxes-done", "--since", String(fromMs)], { timeoutSecs: 120, env: TRUST_ENV });
      return (JSON.parse(r.stdoutText || "{}") as { sandboxes?: SandboxUse[] }).sandboxes ?? [];
    },
    countedCalls: async (fromMs: number, toMs: number): Promise<UsageEvent[]> =>
      proxyLogToEvents((await rt.exec(["cat", PROXY_LOG])).stdoutText, rt.id).filter((e) => e.occurred_at_unix_millis >= fromMs && e.occurred_at_unix_millis <= toMs),
  };
}
