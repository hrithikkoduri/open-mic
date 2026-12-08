// The apl panel's detail views, opened with Enter from a tab (SPEC §5.10): a task (what the customer wants, what they
// won't volunteer, what success means, the last result) and a conversation (the verdict, then each turn, colour-coded).
import type { PlanSummary } from "./panel-tabs.ts";
import { bold, tone } from "./style.ts";

/** Plain text in lines of at most `width` characters. */
function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

const back = (what: string) => `  ${tone.line(`← esc back to ${what}`)}`;
const heading = (s: string) => `  ${tone.muted(s)}`;
const bullets = (items: string[], w: number) => items.flatMap((t) => wrap(t, w - 2).map((l, i) => `  ${i ? "  " : tone.muted("• ")}${l}`));

export interface LastResult {
  pass: boolean;
  reason?: string;
  persona?: string;
}

/** One task: what the customer wants, what they won't volunteer, what success means, and how it went last. */
export function taskView(task: PlanSummary["tasks"][number], plan: PlanSummary, last: LastResult | undefined, width: number): string[] {
  const w = width - 4;
  const goals = task.goal_ids.map((g) => `${tone.brand(String(plan.goals.findIndex((x) => x.id === g) + 1))} ${plan.goals.find((x) => x.id === g)?.text ?? g}`);
  const out = ["", back("the plan"), "", ...wrap(task.title, w).map((l) => `  ${bold(l)}`), ""];
  out.push(heading("TESTS"), ...goals.flatMap((g) => wrap(g, w).map((l) => `  ${l}`)), "");
  if (task.opening) out.push(heading("THE CUSTOMER"), ...wrap(task.opening, w).map((l) => `  ${l}`), "");
  if (task.hidden_details?.length) out.push(heading("WON'T SAY UNLESS ASKED"), ...bullets(task.hidden_details, w), "");
  if (task.success_criteria?.length) out.push(heading("SUCCESS MEANS"), ...bullets(task.success_criteria, w), "");
  out.push(heading("LAST RESULT"));
  if (!last) out.push(`  ${tone.line("· not run yet")}`);
  else {
    out.push(`  ${last.pass ? tone.pass("✓ passed") : tone.fail("✗ failed")}${last.persona ? tone.muted(` · with ${last.persona}`) : ""}`);
    if (last.reason) out.push(...wrap(last.reason, w).map((l) => `  ${tone.muted(l)}`));
  }
  return out;
}

export interface ConversationData {
  live: boolean;
  run: {
    turns?: Array<{ role: "user" | "agent" | "step"; text: string }>;
    verdict?: { pass: boolean; reason: string; blame?: string };
  };
}

const BLAME: Record<string, string> = { agent: "the agent", simulator: "the simulated customer", fake_service: "a fake service", harness: "Agent Playground" };

/** A pair's conversation: the verdict on top, then the customer (amber, by name), the agent (violet) and its tool steps (dim). */
export function conversationView(data: ConversationData | undefined, title: string, customer: string, width: number): string[] {
  const w = width - 4;
  const out = ["", back("the rounds"), "", ...wrap(title, w).map((l) => `  ${bold(l)}`), ""];
  if (!data) return [...out, `  ${tone.muted("Loading the conversation…")}`];
  const v = data.run.verdict;
  if (v) {
    out.push(`  ${v.pass ? tone.pass(bold("✓ PASSED")) : tone.fail(bold("✗ FAILED"))}${!v.pass && v.blame ? tone.muted(` · blamed on ${BLAME[v.blame] ?? v.blame}`) : ""}`);
    out.push(...wrap(v.reason, w).map((l) => `  ${l}`), "", `  ${tone.line("─".repeat(w))}`);
  } else if (data.live) out.push(`  ${tone.yours("● running")}`, "");
  for (const t of data.run.turns ?? []) {
    if (t.role === "step") {
      const one = t.text.replace(/\s+/g, " ");
      out.push(`  ${tone.line(`· ${one.length > w - 2 ? `${one.slice(0, w - 3)}…` : one}`)}`);
      continue;
    }
    const who = t.role === "user" ? tone.yours(bold(customer)) : tone.brand(bold("Agent"));
    out.push("", `  ${who}`, ...wrap(t.text, w).map((l) => `  ${l}`));
  }
  return out;
}
