// Can Runta checkpoints reset the agent computer between pairs? One computer gets a file, a running background
// process and a locked network; we checkpoint it, change the file, restore the checkpoint into a new computer,
// and check what came back. Deletes both computers and the checkpoint. Run: npx tsx probes/checkpoint-reset.ts
import { account, keySecretName, sh, type RuntimeLike } from "@open-mic/runta";
import type { Runtime } from "@runta/runta-sdk";

const acct = account();
const clock = () => new Date().toISOString().slice(11, 19);
const log = (s: string) => console.log(`[${clock()}] ${s}`);
const secret = (await acct.runta.secrets.list()).find((s) => s.displayName === keySecretName("openai"));
const timed = async <T>(label: string, run: () => Promise<T>) => {
  const t = Date.now();
  const r = await run();
  log(`${label}: ${((Date.now() - t) / 1000).toFixed(1)} s`);
  return r;
};

let original: Runtime | undefined;
let restored: Runtime | undefined;
let checkpointId: string | undefined;
try {
  original = await timed("create a computer", () => acct.runta.runtimes.create(`open-mic-ckpt-${Date.now().toString(36)}`, { vcpus: 2, memoryMib: 4096, timeoutMs: 600_000 }));
  const o = original as unknown as RuntimeLike;
  await sh(o, "mkdir -p /work && echo before > /work/state.txt");
  await sh(o, "systemd-run --unit=open-mic-ticker --collect sh -c 'while true; do date +%s >> /work/ticks; sleep 1; done'");
  if (secret)
    await acct.rest.patchRuntime(o.id, {
      secret_configuration: [{ secret_id: secret.id, egress_rules: [{ host_pattern: "api.openai.com", action: "header", name: "Authorization", value_template: "Bearer ${secret}" }] }],
    });
  await o.egress.setPolicy({ mode: "allowlist", allowedHosts: ["api.openai.com"], deniedHosts: [] });
  await new Promise((r) => setTimeout(r, 5000));

  const ckpt = await timed("save a checkpoint", () => original!.checkpoints.create("full", "open-mic-reset-test", { timeoutMs: 900_000 }));
  checkpointId = ckpt.id;
  log(`checkpoint ${ckpt.id.slice(0, 8)} state ${ckpt.state}`);
  await sh(o, "echo after > /work/state.txt");

  restored = await timed("restore it into a new computer", () => original!.restore(ckpt.id, { name: `open-mic-ckpt-r-${Date.now().toString(36)}`, timeoutMs: 900_000 }));
  const r = restored as unknown as RuntimeLike;
  log(`file on the new computer: ${(await sh(r, "cat /work/state.txt")).out.trim()} (expect "before")`);
  const a = (await sh(r, "wc -l < /work/ticks")).out.trim();
  await new Promise((res) => setTimeout(res, 4000));
  const b = (await sh(r, "wc -l < /work/ticks")).out.trim();
  log(
    `background process on the new computer: ${Number(b) > Number(a) ? "still running" : "not running"} (ticks ${a} → ${b} in 4 s); unit: ${(await sh(r, "systemctl is-active open-mic-ticker")).out.trim()}`,
  );
  const info = (await acct.rest.api<{ data: { egress_policy: unknown; secret_configuration: unknown[] } }>("GET", `/v2/runtimes/${r.id}`)).data;
  log(`network on the new computer: ${JSON.stringify(info.egress_policy)}; key-swap rules: ${info.secret_configuration.length}`);
  log(`github from the new computer: ${(await sh(r, "curl -s -o /dev/null -w '%{http_code}' --max-time 8 https://github.com")).out.trim()} (000 = blocked)`);
} catch (err) {
  log(`failed: ${(err as Error).message.slice(0, 300)}`);
} finally {
  await restored?.delete().catch(() => {});
  await original?.delete().catch(() => {});
  if (checkpointId) await acct.runta.checkpoints.delete(checkpointId).catch(() => {});
  log("deleted both computers and the checkpoint");
}
