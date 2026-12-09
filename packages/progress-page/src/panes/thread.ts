// A test conversation as the things worth showing: what each side said, and between the agent's lines what it did
// (handed over to another agent, called a tool, wrote something to its memory, hit a guardrail). Pure.
import type { WatchTurn } from "@open-mic/core";

export type Item =
  | { kind: "user"; text: string; at: string }
  | { kind: "agent"; text: string; at: string; speaker: string }
  | { kind: "handoff"; to: string }
  | { kind: "tool"; tool: string; args: Array<[string, string]>; output?: string; failed?: boolean }
  | { kind: "memory"; entries: Array<[string, string]> }
  | { kind: "guard"; text: string; why?: string };

type Json = Record<string, unknown>;
const parse = (text: string): { kind: string; body: Json } => {
  const space = text.indexOf(" ");
  try {
    return { kind: text.slice(0, space), body: JSON.parse(text.slice(space + 1)) as Json };
  } catch {
    return { kind: space < 0 ? text : text.slice(0, space), body: {} };
  }
};
const words = (key: string) => key.replace(/_/g, " ");
const value = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v));
const entries = (o: unknown): Array<[string, string]> => (o && typeof o === "object" ? Object.entries(o as Json).map(([k, v]) => [words(k), value(v)]) : []);

export function thread(turns: WatchTurn[], all: WatchTurn[]): Item[] {
  // Who speaks first is the agent the first handoff leaves.
  const first = all.map((t) => (t.role === "step" ? parse(t.text) : undefined)).find((s) => s?.kind === "handoff");
  let speaker = typeof first?.body.from === "string" ? first.body.from : "Your agent";
  const out: Item[] = [];
  for (const t of turns) {
    if (t.role === "user") out.push({ kind: "user", text: t.text, at: t.at });
    else if (t.role === "agent") out.push({ kind: "agent", text: t.text, at: t.at, speaker });
    else {
      const { kind, body } = parse(t.text);
      if (kind === "handoff" && typeof body.to === "string") {
        speaker = body.to;
        out.push({ kind: "handoff", to: body.to });
      } else if (kind === "tool_call") {
        if (typeof body.agent === "string") speaker = body.agent;
        out.push({ kind: "tool", tool: value(body.tool), args: entries(body.args) });
      } else if (kind === "tool_result" || kind === "tool_error") {
        // What the tool gave back, or the error it ended in, goes on the call it answers.
        const call = out.findLast((i) => i.kind === "tool" && i.output === undefined);
        if (call?.kind === "tool") {
          call.output = value(body.output ?? body.error ?? body.message ?? body);
          if (kind === "tool_error") call.failed = true;
        }
      } else if (kind === "context_update") out.push({ kind: "memory", entries: entries(body) });
      else if (kind === "guardrail_tripped") out.push({ kind: "guard", text: value(body.guardrail ?? body.name ?? "A guardrail"), ...(typeof body.reasoning === "string" && { why: body.reasoning }) });
      else out.push({ kind: "guard", text: t.text });
    }
  }
  return out;
}

/** How the conversation ended, in the person's terms. */
export function ending(reason: string | undefined, first: string): string {
  if (reason === "user_satisfied") return `${first} left satisfied`;
  if (reason === "user_gave_up") return `${first} left unsatisfied`;
  if (reason === "max_turns") return "The conversation hit its turn limit";
  return reason ? words(reason) : "The conversation ended";
}

/** A verdict that goes against how the user left needs a word: the judge grades the rules, never the user's mood. */
export function againstTheMood(passed: boolean, endReason: string | undefined, first: string): string | undefined {
  if (passed && endReason === "user_gave_up") return `${first} left unsatisfied and it still passed: a test is graded on its rules, not on whether the user was pleased.`;
  if (!passed && endReason === "user_satisfied") return `${first} left satisfied and it still failed: a test is graded on its rules, and a user can be happy with a wrong answer.`;
  return undefined;
}

export const BLAME: Record<string, string> = { agent: "Your agent's fault", plan: "A gap in the plan", simulator: "The simulated user's mistake", infra: "A setup problem, not your agent" };
