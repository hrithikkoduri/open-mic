// Does a computer stay on the same gateway machine? Samples the gateway certificate 6 times over ~90 s on 3 computers,
// including across a network-rule change. Deletes the computers. Run: npx tsx probes/gateway-stability.ts
import { account, sh, type RuntimeLike } from "@agent-playground/runta";
const acct = account();
const gw = async (rt: RuntimeLike) => (await sh(rt, "curl -sv https://api.openai.com -o /dev/null 2>&1 | grep -i 'issuer:' | sed 's/.*intermediate://' | cut -c1-8")).out.trim();
await Promise.all(
  [0, 1, 2].map(async (i) => {
    const name = `apl-stab-${Date.now().toString(36)}${i}${Math.random().toString(36).slice(2, 5)}`;
    let rt: RuntimeLike | undefined;
    try {
      rt = (await acct.runta.runtimes.create(name, { vcpus: 2, memoryMib: 2048, timeoutMs: 600_000 })) as unknown as RuntimeLike;
      const seen: string[] = [];
      for (let k = 0; k < 6; k++) {
        if (k === 3) await rt.egress.setPolicy({ mode: "allowlist", allowedHosts: ["api.openai.com"], deniedHosts: [] });
        seen.push(await gw(rt));
        await new Promise((r) => setTimeout(r, 15000));
      }
      console.log(`computer ${rt.id.slice(0, 8)}: ${seen.join(" ")}${new Set(seen).size === 1 ? "  (same every time)" : "  (CHANGED)"}`);
    } catch (e) {
      console.log(name, "skipped:", (e as Error).message.slice(0, 80));
    } finally {
      const left = rt ?? (await acct.runta.runtimes.list().catch(() => [])).find((r) => r.name === name);
      await left?.delete().catch(() => {});
    }
  }),
);
