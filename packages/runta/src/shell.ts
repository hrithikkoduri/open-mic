// Running commands on a Runta computer through exec (SPEC §5.3, M0 #4).
export interface ExecResult {
  exitCode: number;
  stdoutText: string;
  stderrText: string;
}

/** The parts of the SDK's Runtime we use; tests pass a fake. */
export interface RuntimeLike {
  readonly id: string;
  exec(command: string | readonly string[], options?: { timeoutSecs?: number | null; env?: Record<string, string> | null; cwd?: string | null; stdin?: string | null }): Promise<ExecResult>;
  files: { write(path: string, content: string | Uint8Array, options?: { executable?: boolean }): Promise<void>; upload(src: string, dst: string): Promise<void> };
  egress: { setPolicy(policy: { mode: "allowlist" | "denylist"; allowedHosts: string[]; deniedHosts: string[] }): Promise<unknown> };
  updateIdleSuspendAfterSecs(secs: number | null): Promise<unknown>;
  delete(): Promise<void>;
}

export async function sh(rt: RuntimeLike, command: string, timeoutSecs = 120) {
  const r = await rt.exec(["sh", "-lc", command], { timeoutSecs });
  return { code: r.exitCode, out: r.stdoutText, err: r.stderrText };
}

/** Like sh, but throws with the output's tail when the command fails. */
export async function mustSh(rt: RuntimeLike, command: string, timeoutSecs = 120, what = command) {
  const r = await sh(rt, command, timeoutSecs);
  if (r.code !== 0) throw new Error(`${what} failed (exit ${r.code}): ${(r.err || r.out).trim().slice(-800)}`);
  return r.out;
}

const quote = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

/**
 * The systemd-run command that starts a long-running process. The SDK's detached exec is plain exec and
 * times out at 30 s, and `nohup … &` dies with the exec call; systemd-run survives (FRICTION #21).
 * An existing unit of the same name is stopped first, so this is safe to run twice.
 */
export function systemdRunCommand(unit: string, command: string, { cwd, env = {} }: { cwd?: string; env?: Record<string, string> } = {}) {
  const setenv = Object.entries(env).map(([k, v]) => `--setenv=${quote(`${k}=${v}`)}`);
  const parts = ["systemd-run", `--unit=${unit}`, "--collect", "--property=Restart=no", ...(cwd ? [`--working-directory=${quote(cwd)}`] : []), ...setenv, "sh", "-c", quote(command)];
  return `systemctl stop ${unit} 2>/dev/null; systemctl reset-failed ${unit} 2>/dev/null; ${parts.join(" ")}`;
}

export async function startUnit(rt: RuntimeLike, unit: string, command: string, options: { cwd?: string; env?: Record<string, string> } = {}) {
  await mustSh(rt, systemdRunCommand(unit, command, options), 60, `starting ${unit}`);
}

/** Run `check` every second until it exits 0, or throw after `timeoutSecs` with the unit's last log lines. */
export async function waitUntil(rt: RuntimeLike, check: string, timeoutSecs: number, unit?: string) {
  const deadline = Date.now() + timeoutSecs * 1000;
  while (Date.now() < deadline) {
    if ((await sh(rt, check, 30)).code === 0) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  const logs = unit ? (await sh(rt, `journalctl -u ${unit} --no-pager -n 20 2>&1`)).out : "";
  throw new Error(`not ready after ${timeoutSecs} s: ${check}${logs ? `\n${logs.trim()}` : ""}`);
}
