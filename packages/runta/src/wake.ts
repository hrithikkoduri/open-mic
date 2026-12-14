// Waking a playground whose computers Runta shut down (open-mic and open-mic connect). Both computers boot again with
// their disk, public port and network setting kept (bootIfShutDown); what systemd-run started is gone. Here the
// progress page starts again with the token it already had, so its link stays the same. The agent's own services come
// back before its next conversation (before-pair.ts), and Claude Code when open-mic connect opens it.
import { bootIfShutDown, parseComputerName, type Account } from "./playground.ts";
import { startProgressPage } from "./playground-computer.ts";
import { sh, type RuntimeLike } from "./shell.ts";

type Computer = Awaited<ReturnType<Account["runta"]["runtimes"]["list"]>>[number];

export const isShutDown = (rt: Computer) => String(rt.cachedInfo.status) === "shutdown";

export async function wakePlayground(acct: Account, playground: Computer): Promise<void> {
  const parts = parseComputerName(playground.name);
  if (parts?.role !== "playground") throw new Error(`${playground.name} isn't a playground computer`);
  const agentName = playground.name.replace(/^open-mic-playground-/, "open-mic-agent-"); // computerName's other role
  const agent = (await acct.runta.runtimes.list(["shutdown"])).find((r) => r.name === agentName);
  await Promise.all([bootIfShutDown(acct, playground), agent && bootIfShutDown(acct, agent)]);
  const rt = playground as unknown as RuntimeLike;
  const repoPath = (await sh(rt, `d=$(ls -d /work/*/.open-mic/${parts.playground} 2>/dev/null | head -1) && dirname "$(dirname "$d")"`, 30)).out.trim();
  if (!repoPath) throw new Error(`${playground.name} started again, but its repo isn't under /work`);
  await startProgressPage(rt, repoPath, parts.playground);
}
