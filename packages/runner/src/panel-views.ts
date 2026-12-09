// The open-mic panel's details, opened in place under a task or a failure with Enter (SPEC §5.10): a task (who the user is
// and what they want, who plays them, what they won't volunteer, what success means, the last result) and a conversation (the verdict, then each
// turn, colour-coded). The list nests them; these are their lines at the width they get.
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

const heading = (s: string) => `  ${tone.muted(s)}`;
const bullets = (items: string[], w: number) => items.flatMap((t) => wrap(t, w - 2).map((l, i) => `  ${i ? "  " : tone.muted("• ")}${l}`));

export interface LastResult {
  pass: boolean;
  reason?: string;
  persona?: string;
}

/** One task: who the user is and what they want, who plays them, what they won't volunteer, what success means, and how it went last. */
export function taskDetail(task: PlanSummary["tasks"][number], plan: PlanSummary, last: LastResult | undefined, width: number): string[] {
  const w = width - 4;
  // Wrapped as plain text, then the goal's number coloured: colour codes must not count toward the width.
  const goals = task.goal_ids.flatMap((g) => {
    const n = String(plan.goals.findIndex((x) => x.id === g) + 1);
    return wrap(`${n} ${plan.goals.find((x) => x.id === g)?.text ?? g}`, w).map((l, i) => (i ? `  ${l}` : tone.brand(n) + l.slice(n.length)));
  });
  const out = task.title.length > w ? [...wrap(task.title, w).map((l) => `  ${bold(l)}`), ""] : []; // the list cut it short
  out.push(heading("TESTS"), ...goals.map((l) => `  ${l}`), "");
  if (task.opening) out.push(heading("THE USER"), ...wrap(task.opening, w).map((l) => `  ${l}`), "");
  const who = plan.personas.find((p) => p.id === plan.played?.[task.id]);
  if (who) out.push(heading("PLAYED, EVERY ROUND"), ...wrap(`${who.name}${who.voice ? `: ${who.voice}` : ""}`, w).map((l, i) => `  ${i ? l : tone.brand(l)}`), "");
  if (task.hidden_details?.length) out.push(heading("WON'T SAY UNLESS ASKED"), ...bullets(task.hidden_details, w), "");
  if (task.follow_ups?.length) out.push(heading("THEN GOES ON TO"), ...bullets(task.follow_ups, w), "");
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
    service_calls?: Array<{ service: string; method: string; path: string; status: number; answered_by: string; fault?: string; answered?: string }>;
  };
}

const HOW: Record<string, string> = { pinned: "pinned reply", recorded: "recorded reply", llm: "written reply", no_brief: "no brief for this service" };
const BLAME: Record<string, string> = { agent: "the agent", simulator: "the simulated user", fake_service: "a fake service", harness: "Open Mic" };

/** A pair's conversation: the verdict on top, then the user (red, with how they behave), the agent (bright) and its tool steps (dim). */
export function conversationDetail(data: ConversationData | undefined, behaviour: string, width: number): string[] {
  const w = width - 4;
  const out: string[] = [];
  if (!data) return [...out, `  ${tone.muted("Loading the conversation…")}`];
  const v = data.run.verdict;
  if (v) {
    out.push(`  ${v.pass ? tone.pass(bold("✓ PASSED")) : tone.fail(bold("✗ FAILED"))}${!v.pass && v.blame ? tone.muted(` · blamed on ${BLAME[v.blame] ?? v.blame}`) : ""}`);
    out.push(...wrap(v.reason, w).map((l) => `  ${l}`), "", `  ${tone.line("─".repeat(w))}`);
  } else if (data.live) out.push(`  ${tone.brand("● running")}`, "");
  // What the simulated services answered: one line per call, and under it the start of the reply.
  const calls = data.run.service_calls ?? [];
  if (calls.length) {
    out.push("", `  ${tone.muted(`OUTSIDE SERVICES · ${calls.length} call${calls.length === 1 ? "" : "s"}, answered by the simulated services`)}`);
    for (const c of calls) {
      const how = c.fault
        ? tone.fail(`made to fail: ${c.fault.replace(/_/g, " ")}`)
        : c.answered_by === "broken"
          ? tone.fail("the simulated service broke")
          : tone.muted(HOW[c.answered_by] ?? c.answered_by);
      const head = `${c.method} ${c.service}${c.path}`;
      out.push(`  ${head.length > w - 24 ? `${head.slice(0, w - 25)}…` : head} ${c.status < 400 ? tone.pass(String(c.status)) : tone.fail(String(c.status))} ${how}`);
      if (c.answered) out.push(`  ${tone.line(`  ↳ ${c.answered.replace(/\s+/g, " ").slice(0, Math.max(20, w - 6))}`)}`);
    }
    out.push("", `  ${tone.line("─".repeat(w))}`);
  }
  for (const t of data.run.turns ?? []) {
    if (t.role === "step") {
      const one = t.text.replace(/\s+/g, " ");
      out.push(`  ${tone.line(`· ${one.length > w - 2 ? `${one.slice(0, w - 3)}…` : one}`)}`);
      continue;
    }
    const who = t.role === "user" ? tone.brand(bold("User")) + tone.muted(` · ${behaviour.toLowerCase()}`) : tone.brand(bold("Agent"));
    out.push("", `  ${who}`, ...wrap(t.text, w).map((l) => `  ${l}`));
  }
  return out;
}
