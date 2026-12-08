// Before each pair (SPEC §5.4): make sure the agent's own services are up, restarting any that crashed (and
// saying so, with their log), then reset and prepare as the config and the task say. Anything that can't be
// healed here fails with the output Claude Code needs to fix it.
import type { AgentConfig, Task } from "@agent-playground/core";
import { agentEnv } from "@agent-playground/harness";
import { REPO_DIR } from "./agent-computer.ts";
import { TRUST_ENV } from "./counting-proxy.ts";
import { sh, startUnit, waitUntil, type RuntimeLike } from "./shell.ts";

export interface BeforePairNote {
  what: "restarted" | "reset" | "prepared";
  service?: string;
  detail: string;
}

export class BeforePairFailure extends Error {}

export async function beforePair(rt: RuntimeLike, config: AgentConfig, task?: Pick<Task, "id" | "prepare">, readyTimeoutS = 120): Promise<BeforePairNote[]> {
  const notes: BeforePairNote[] = [];
  const env = agentEnv(config, task?.id ?? "setup", { PATH: "/usr/local/bin:/usr/bin:/bin", HOME: "/root", ...TRUST_ENV });

  for (const proc of config.start) {
    if (!proc.ready) continue;
    if ((await sh(rt, `cd ${REPO_DIR} && ${proc.ready}`, 30)).code === 0) continue;
    const unit = `apl-start-${proc.name}`;
    const before = (await sh(rt, `journalctl -u ${unit} --no-pager -n 40 2>&1 | tail -40`)).out.trim();
    await startUnit(rt, unit, proc.run, { cwd: REPO_DIR, env });
    try {
      await waitUntil(rt, `cd ${REPO_DIR} && ${proc.ready}`, readyTimeoutS, unit);
    } catch (err) {
      throw new BeforePairFailure(`service "${proc.name}" was down and didn't come back after a restart: ${(err as Error).message}\nIts log before the restart:\n${before}`);
    }
    notes.push({ what: "restarted", service: proc.name, detail: `"${proc.name}" wasn't answering its ready check, so it was restarted. Its log before the restart:\n${before}` });
  }

  if (config.reset.mode === "command") {
    const r = await sh(rt, `cd ${REPO_DIR} && ${config.reset.run}`, 300);
    if (r.code !== 0) throw new BeforePairFailure(`reset command failed (exit ${r.code}): ${(r.err || r.out).trim().slice(-1500)}`);
    notes.push({ what: "reset", detail: config.reset.run });
  }

  if (task?.prepare) {
    const r = await sh(rt, `cd ${REPO_DIR} && ${task.prepare}`, 300);
    if (r.code !== 0) throw new BeforePairFailure(`task "${task.id}" prepare command failed (exit ${r.code}): ${(r.err || r.out).trim().slice(-1500)}`);
    notes.push({ what: "prepared", detail: task.prepare });
  }
  return notes;
}
