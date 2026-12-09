// The open-mic list / open-mic connect picker with made-up playgrounds, for a look at it in a real terminal. Picks nothing.
// Run: npx tsx probes/picker-look.ts
import { pickPlayground } from "../packages/runner/src/playground-picker.ts";

const now = Date.now();
const at = new Date(now - 3_600_000).toISOString();
const round = (n: number, core: number, fresh: number) => ({ n, status: "done" as const, started_at: at, pairs: [], usd: 0.4, core_pass_rate: core, fresh_pass_rate: fresh });
const entry = (playground: string, repo: string, hash: string, mins: number, state?: object) => ({
  playground,
  repo_slug: repo,
  repo_hash: hash,
  runtime_id: playground,
  computer: playground,
  computer_state: "running",
  last_activity_ms: now - mins * 60_000,
  ...(state && { state }),
});
const picked = await pickPlayground(
  [
    entry("wrong-booking", "airline-agent-m5", "06ae59", 3, {
      playground_id: "w",
      status: "fixing",
      budget: { limit_usd: 3, spent_usd: 0.92, warned: false },
      rounds: [round(1, 0.6, 0.4), round(2, 0.85, 0.8)],
    }),
    entry("refund-policy", "airline-agent-m5", "06ae59", 140, { playground_id: "r", status: "ready", budget: { limit_usd: 2, spent_usd: 0, warned: false }, rounds: [] }),
    entry("tone-and-escalation", "support-bot", "a1b2c3", 30),
    entry("books-meetings", "calendar-agent", "d4e5f6", 2900, {
      playground_id: "b",
      status: "done",
      budget: { limit_usd: 5, spent_usd: 4.1, warned: true },
      rounds: [round(1, 0.5, 0.5), round(2, 0.95, 0.9)],
    }),
  ] as never,
  "06ae59",
  "4 playgrounds · type to search, Enter to connect",
);
console.log("picked", picked.playground);
