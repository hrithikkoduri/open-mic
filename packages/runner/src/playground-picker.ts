// open-mic list / open-mic connect: the playgrounds in the user's Runta account as aligned rows, and a picker with arrow keys
// and type-to-search. This repo's playgrounds come first.
import search, { Separator } from "@inquirer/search";
import type { PlaygroundEntry } from "@open-mic/runta";
import { bold, dim, green, red, yellow } from "./style.ts";

const pct = (x?: number) => (x === undefined ? "–" : `${Math.round(x * 100)}%`);

export function ago(ms: number | undefined, now = Date.now()): string {
  if (ms === undefined) return "";
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

/** Status in a few words: what the playground is doing, coloured. */
export function statusWords(e: PlaygroundEntry): string {
  if (e.computer_state === "shutdown") return dim("shut down · starts again when you connect");
  if (e.computer_state !== "running") return dim(`computer ${e.computer_state}`);
  const s = e.state;
  if (!s) return dim("waiting for its first round");
  const last = s.rounds.at(-1);
  if (s.status === "running" && last) {
    const done = last.pairs.filter((p) => p.status !== "queued" && p.status !== "running").length;
    return yellow(`round ${last.n} running · ${done}/${last.pairs.length} pairs`);
  }
  if (s.status === "over_budget") return red("budget spent");
  if (!last) return dim("ready, no rounds yet");
  return `${s.status === "fixing" ? "fixing after" : "done:"} round ${last.n}`;
}

/** The numbers: the latest finished round's pass rates, and spend against the budget. */
export function numbers(e: PlaygroundEntry): string {
  const s = e.state;
  if (!s) return "";
  const done = s.rounds.filter((r) => r.status === "done").at(-1);
  const rates = done ? `core ${pct(done.core_pass_rate)} · fresh ${pct(done.fresh_pass_rate)}` : "";
  return [rates, `$${s.budget.spent_usd.toFixed(2)}/$${s.budget.limit_usd.toFixed(2)}`].filter(Boolean).join(" · ");
}

/** This repo's playgrounds first, then the most recently active. */
export function sortEntries(entries: PlaygroundEntry[], repoHash?: string): PlaygroundEntry[] {
  return [...entries].sort(
    (a, b) => Number(b.repo_hash === repoHash) - Number(a.repo_hash === repoHash) || (b.last_activity_ms ?? 0) - (a.last_activity_ms ?? 0) || a.playground.localeCompare(b.playground),
  );
}

const visible = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "").length;
const pad = (s: string, w: number) => s + " ".repeat(Math.max(0, w - visible(s)));

/** Cuts a line to `width` visible characters (colour codes kept, not counted), ending in "…" when cut. */
export function fit(line: string, width: number): string {
  if (visible(line) <= width) return line;
  let out = "";
  let shown = 0;
  for (const part of line.split(/(\x1b\[[0-9;]*m)/)) {
    if (part.startsWith("\x1b[")) out += part;
    else {
      const room = Math.max(0, width - 1 - shown);
      out += part.slice(0, room);
      shown += Math.min(part.length, room);
    }
  }
  return `${out}…\x1b[0m`;
}

/** One aligned line per playground: name, repo, status, numbers, last activity. */
export function rows(entries: PlaygroundEntry[], now = Date.now()): string[] {
  const cols = entries.map((e) => [bold(e.playground), dim(e.repo_slug), statusWords(e), numbers(e), dim(ago(e.last_activity_ms, now))]);
  const widths = [0, 1, 2, 3].map((i) => Math.max(0, ...cols.map((c) => visible(c[i]))));
  return cols.map((c) =>
    c
      .map((cell, i) => (i < 4 ? pad(cell, widths[i]) : cell))
      .join("  ")
      .trimEnd(),
  );
}

/** Arrow keys to move, type to search by playground or repo, Enter to choose. */
export async function pickPlayground(entries: PlaygroundEntry[], repoHash: string | undefined, message: string): Promise<PlaygroundEntry> {
  const sorted = sortEntries(entries, repoHash);
  const lines = rows(sorted).map((l) => fit(l, (process.stdout.columns || 120) - 4));
  const here = sorted.filter((e) => e.repo_hash === repoHash).length;
  return search<PlaygroundEntry>({
    message,
    pageSize: 12,
    source: (term) => {
      const t = (term ?? "").toLowerCase();
      const choices = sorted.map((e, i) => ({ e, i })).filter(({ e }) => !t || e.playground.includes(t) || e.repo_slug.includes(t));
      const out: Array<{ value: PlaygroundEntry; name: string; short: string } | Separator> = [];
      for (const { e, i } of choices) {
        if (!t && here && i === here) out.push(new Separator(dim("── other repos ──")));
        out.push({ value: e, name: lines[i], short: `${e.playground} (${e.repo_slug})` });
      }
      return out;
    },
    theme: { style: { searchTerm: (s: string) => green(s) } },
  });
}
