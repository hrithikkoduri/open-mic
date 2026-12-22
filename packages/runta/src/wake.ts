// Waking a playground whose computers Runta shut down (open-mic and open-mic connect). Each computer boots again with
// its disk, public port and network setting kept (bootIfShutDown); what systemd-run started is gone. The playground
// computer comes first and alone: the conversation and the watch page live there. The agent computer is only needed for
// rounds, and Runta can refuse it on its own (no room on its server, FRICTION "a shut-down computer keeps its disk"), so
// its refusal is reported, not fatal: setup_agent_computer starts or rebuilds it before the next round.
import { IDLE_SUSPEND_SECS } from "./agent-computer.ts";
import { bootIfShutDown, parseComputerName, type Account } from "./playground.ts";
import { startKeepAwake, startProgressPage } from "./playground-computer.ts";
import { sh, type RuntimeLike } from "./shell.ts";

type Computer = Awaited<ReturnType<Account["runta"]["runtimes"]["list"]>>[number];

export const isShutDown = (rt: Computer) => String(rt.cachedInfo.status) === "shutdown";

export interface WakeResult {
  /** The agent computer: already up or started again, still off (with Runta's reason), or not there at all. */
  agent: { state: "up" } | { state: "off"; why: string } | { state: "missing" };
}

export const agentNameFor = (playgroundName: string) => playgroundName.replace(/^open-mic-playground-/, "open-mic-agent-"); // computerName's other role

export async function wakePlayground(acct: Account, playground: Computer): Promise<WakeResult> {
  const parts = parseComputerName(playground.name);
  if (parts?.role !== "playground") throw new Error(`${playground.name} isn't a playground computer`);
  await bootIfShutDown(acct, playground);
  const rt = playground as unknown as RuntimeLike;
  await rt.updateIdleSuspendAfterSecs(IDLE_SUSPEND_SECS); // computers set up before the watchdog had it off
  const repoPath = (await sh(rt, `d=$(ls -d /work/*/.open-mic/${parts.playground} 2>/dev/null | head -1) && dirname "$(dirname "$d")"`, 30)).out.trim();
  if (!repoPath) throw new Error(`${playground.name} started again, but its repo isn't under /work`);
  await startProgressPage(rt, repoPath, parts.playground);
  await startKeepAwake(rt, repoPath, parts.playground);
  return { agent: await wakeAgent(acct, agentNameFor(playground.name)) };
}

async function wakeAgent(acct: Account, name: string): Promise<WakeResult["agent"]> {
  const agent = (await acct.runta.runtimes.list(["running", "suspended", "paused", "creating", "shutdown"])).find((r) => r.name === name);
  if (!agent) return { state: "missing" };
  try {
    await bootIfShutDown(acct, agent);
    await agent.updateIdleSuspendAfterSecs(IDLE_SUSPEND_SECS);
    return { state: "up" };
  } catch (err) {
    return { state: "off", why: (err as Error).message };
  }
}

/** One line for the terminal about the agent computer after a wake, or undefined when there is nothing to say. */
export function agentNote(result: WakeResult): string | undefined {
  if (result.agent.state === "off") return `The agent computer didn't start (${result.agent.why.replace(/\.$/, "")}). Rounds need it: Claude Code starts or rebuilds it before the next round.`;
  if (result.agent.state === "missing") return "The agent computer is gone. Claude Code sets up a new one before the next round.";
  return undefined;
}
