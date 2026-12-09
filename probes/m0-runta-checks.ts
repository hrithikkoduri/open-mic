// M0 Runta checks (SPEC §11 #4–#7). Boots one runtime, checks it, always deletes it.
// Prints timings and facts only, never secret values.
//   #7 Docker inside the VM
//   #4 execDetached daemon survives; exec round-trip time; published port served with an allowlist on
//   #5 llm_usage event timestamps and lag
//   #6 does a busy VM in idle-suspend mode sleep when no exec arrives?
// Run: npx tsx probes/m0-runta-checks.ts
import { execFileSync } from "node:child_process";
import { Runta, type Runtime } from "@runta/runta-sdk";
import { runtaRest } from "@open-mic/runta";

process.loadEnvFile(new URL("../.env", import.meta.url));
const token = process.env.RUNTA_TOKEN;
if (!token) throw new Error("RUNTA_TOKEN missing from .env");

const runta = new Runta();
const { api, patchRuntime } = runtaRest({ token });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const log = (check: string, what: string, value?: unknown) =>
  console.log(`[t+${((Date.now() - t0) / 1000).toFixed(0)}s] ${check} ${what}${value === undefined ? "" : `: ${typeof value === "string" ? value : JSON.stringify(value)}`}`);
const IDLE_SECS = 60;

async function sh(rt: Runtime, cmd: string, timeoutSecs = 60) {
  const r = await rt.exec(["sh", "-lc", cmd], { timeoutSecs });
  return { out: (r.stdoutText + r.stderrText).trim(), code: r.exitCode };
}

/** Start a long-running process as a systemd unit. The SDK's execDetached is plain exec (waits, then times out at 30 s),
 * and `nohup setsid … &` dies with the exec call; systemd-run, `setsid -f`, docker -d and a double fork survive. */
let units = 0;
async function detach(rt: Runtime, cmd: string) {
  const r = await rt.exec(["systemd-run", `--unit=open-mic-${++units}`, "sh", "-c", cmd]);
  if (r.exitCode !== 0) throw new Error(`systemd-run failed: ${r.stderrText}`);
}

/** Every string value in a JSON tree that looks like a URL. */
function urls(node: unknown, found: string[] = []): string[] {
  if (typeof node === "string" && /^https?:\/\//.test(node)) found.push(node);
  else if (node && typeof node === "object") for (const v of Object.values(node)) urls(v, found);
  return found;
}

const name = `m0-checks-${Date.now().toString(36)}`;
log("boot", "creating", name);
const rt = await runta.runtimes.create(name, { vcpus: 2, memoryMib: 2048, idleSuspendAfterSecs: IDLE_SECS, ingressSpecs: [{ protocol: "http", runtimePort: 8080 }], timeoutMs: 600_000 });
log("boot", "ready in", `${((Date.now() - t0) / 1000).toFixed(1)} s`);

try {
  const raw = (await api<{ data: Record<string, unknown> }>("GET", `/v2/runtimes/${rt.id}`)).data;
  log("info", "idle settings", Object.fromEntries(Object.entries(raw).filter(([k]) => /idle|suspend|wake/i.test(k))));
  log(
    "info",
    "os",
    (await sh(rt, ". /etc/os-release; echo $PRETTY_NAME; echo uid=$(id -u) cpus=$(nproc); for b in python3 node docker sudo apt-get; do printf '%s=%s ' $b $(command -v $b || echo none); done")).out,
  );

  // #7 Docker
  let docker = await sh(rt, "docker info --format '{{.ServerVersion}}' 2>&1 | head -2");
  log("#7", "docker present", docker.code === 0 ? docker.out : `no (${docker.out.slice(0, 120)})`);
  if (docker.code === 0) log("#7", "docker run hello-world", (await sh(rt, "docker run --rm hello-world 2>&1 | grep -m1 -E 'Hello from Docker|rror|denied'", 180)).out);
  if (docker.code !== 0) {
    const sudo = (await sh(rt, "sudo -n true 2>&1 && echo yes || echo no")).out;
    log("#7", "passwordless sudo", sudo);
    const install = await sh(
      rt,
      `${sudo.endsWith("yes") ? "sudo -n " : ""}sh -c 'apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq docker.io' > /tmp/docker-install.log 2>&1; echo exit=$?; tail -3 /tmp/docker-install.log`,
      420,
    );
    log("#7", "install docker.io", install.out.slice(0, 300));
    await detach(rt, "dockerd > /tmp/dockerd.log 2>&1");
    await sleep(8000);
    docker = await sh(rt, "(sudo -n docker run --rm hello-world || docker run --rm hello-world) 2>&1 | grep -m1 -E 'Hello from Docker|error|Error|denied' ; tail -2 /tmp/dockerd.log", 240);
    log("#7", "docker run hello-world", docker.out.slice(0, 400));
  }

  // #4a detached daemon: a heartbeat written every second
  await detach(rt, "while true; do date +%s >> /tmp/beats; sleep 1; done");
  // #4c web server for the published port
  await sh(rt, "mkdir -p /tmp/www && echo m0-ok > /tmp/www/index.html");
  await detach(rt, "cd /tmp/www && python3 -m http.server 8080 > /tmp/http.log 2>&1");

  // #4b exec round-trip
  const rtts: number[] = [];
  for (let i = 0; i < 10; i++) {
    const s = Date.now();
    await rt.exec(["true"]);
    rtts.push(Date.now() - s);
  }
  rtts.sort((a, b) => a - b);
  log("#4b", "exec round-trip ms (min / median / max)", `${rtts[0]} / ${rtts[5]} / ${rtts[9]}`);

  await sleep(15_000);
  const beats = (await sh(rt, "wc -l < /tmp/beats; systemctl is-active open-mic-1")).out.split("\n");
  log("#4a", "heartbeat lines after ~15 s, daemon", beats.join(", "));

  // #4c find the public URL and fetch it, before and after an allowlist
  let found = urls((await api("GET", `/v2/runtimes/${rt.id}`)) as unknown).filter((u) => !u.includes("api.runta.com"));
  if (!found.length) {
    try {
      const cli = execFileSync("runta", ["ports", "ls", rt.id, "--json"], { env: { ...process.env, RUNTA_TOKEN: token }, encoding: "utf8" });
      found = urls(JSON.parse(cli));
    } catch (err) {
      log("#4c", "runta ports ls failed", String(err).slice(0, 200));
    }
  }
  log("#4c", "public URLs found", found);
  const fetchPort = async () => {
    for (const u of found) {
      try {
        const res = await fetch(u, { signal: AbortSignal.timeout(15_000) });
        return `${res.status} ${(await res.text()).trim().slice(0, 40)}`;
      } catch (err) {
        return `error ${String(err).slice(0, 80)}`;
      }
    }
    return "no URL";
  };
  log("#4c", "port fetch, default egress", await fetchPort());

  const secret = (await runta.secrets.list()).find((s) => s.displayName === "OPENAI_API_KEY");
  if (!secret) throw new Error("No OPENAI_API_KEY secret on the account");
  await patchRuntime(rt.id, {
    secret_configuration: [{ secret_id: secret.id, egress_rules: [{ host_pattern: "api.openai.com", action: "header", name: "Authorization", value_template: "Bearer ${secret}" }] }],
  });
  await rt.egress.setPolicy({ mode: "allowlist", allowedHosts: ["api.openai.com"], deniedHosts: [] });
  await sleep(6000);
  log("#4c", "github from the VM with allowlist on", (await sh(rt, "curl -s -o /dev/null -w '%{http_code}' --max-time 10 https://github.com; echo \" exit=$?\"")).out);
  log("#4c", "port fetch, allowlist on", await fetchPort());

  // #5 usage events: 5 small calls, VM clock around each
  const body = JSON.stringify({ model: "gpt-5-mini", input: "Reply with the single word ok.", reasoning: { effort: "minimal" }, max_output_tokens: 200 });
  await rt.files.write("/tmp/req.json", body);
  const windows: Array<{ i: number; start: number; end: number; laptopEnd: number }> = [];
  for (let i = 1; i <= 5; i++) {
    const r = await sh(
      rt,
      "s=$(date +%s%3N); code=$(curl -s -o /tmp/res.json -w '%{http_code}' https://api.openai.com/v1/responses -H 'Authorization: Bearer stub' -H 'content-type: application/json' -d @/tmp/req.json); e=$(date +%s%3N); echo $s $e $code",
      90,
    );
    const [start, end, code] = r.out.split(" ");
    windows.push({ i, start: Number(start), end: Number(end), laptopEnd: Date.now() });
    log("#5", `call ${i}`, `HTTP ${code}, ${Number(end) - Number(start)} ms (VM clock)`);
    await sleep(8000);
  }
  log("#5", "VM clock minus laptop clock, ms", Number((await sh(rt, "date +%s%3N")).out) - Date.now());

  type Ev = { id: string; kind: string; occurred_at_unix_millis: number; payload?: { usage?: unknown; timing?: unknown; provider_request_id?: string } };
  const seenAt = new Map<string, number>();
  let usage: Ev[] = [];
  for (let waited = 0; waited <= 180_000 && usage.length < 5; waited += 5000) {
    const res = await api<{ data: { events: Ev[] } }>("GET", `/v2/events?runtime_id=${rt.id}&limit=200`);
    usage = res.data.events.filter((e) => e.kind === "llm_usage");
    for (const e of usage) if (!seenAt.has(String(e.id))) seenAt.set(String(e.id), Date.now());
    if (usage.length < 5) await sleep(5000);
  }
  log("#5", "llm_usage events found", usage.length);
  if (usage[0]) {
    log("#5", "one event's usage and timing", { usage: usage[0].payload?.usage, timing: usage[0].payload?.timing });
    const lastEnd = windows.at(-1)!.laptopEnd;
    log("#5", "lag from last call to all 5 events seen, s", ((Math.max(...seenAt.values()) - lastEnd) / 1000).toFixed(0));
    const sorted = [...usage].sort((a, b) => a.occurred_at_unix_millis - b.occurred_at_unix_millis);
    for (const [i, w] of windows.entries()) {
      const at = sorted[i]?.occurred_at_unix_millis;
      log("#5", `call ${w.i}: event time minus call start / end, ms (VM clock)`, at ? `${at - w.start} / ${at - w.end}` : "no event");
    }
  }

  // #6 idle: no exec for IDLE_SECS + 90 s while the heartbeat daemon is busy
  const quiet = IDLE_SECS + 90;
  log("#6", `no exec for ${quiet} s (idle timeout ${IDLE_SECS} s)`);
  const statuses: string[] = [];
  for (let s = 0; s < quiet; s += 15) {
    await sleep(15_000);
    const info = (await api<{ data: { status: string } }>("GET", `/v2/runtimes/${rt.id}`)).data;
    statuses.push(info.status);
  }
  log("#6", "status every 15 s (API read, no exec)", statuses);
  log("#6", "port fetch after the quiet period", await fetchPort());
  const gap = (await sh(rt, "awk 'NR>1 && $1-p>g {g=$1-p} {p=$1} END {print g}' /tmp/beats; wc -l < /tmp/beats", 120)).out.split("\n");
  log("#6", "largest gap between heartbeats, s / total beats", gap.join(" / "));
} finally {
  await rt.delete();
  log("done", "runtime deleted");
}
