// The judge (SPEC §4.5, §5.4): one LLM call that grades a finished pair against the task's success criteria and
// blames every failure on the agent, the simulated user, the fake service or the harness. Only "agent" failures
// are fixed in the agent's code; the others are fixed in the plan.
import { Verdict, type Goal, type Persona, type ServiceCall, type Task } from "@open-mic/core";

export interface JudgedTurn {
  role: "user" | "agent" | "step";
  text: string;
}

export interface JudgeCase {
  task: Task;
  goals: Goal[];
  persona: Persona;
  turns: JudgedTurn[];
  end_reason: string;
  service_calls: ServiceCall[];
  stderr_tail?: string;
  process_log?: string;
}

/** Strict JSON schema for OpenAI structured outputs: every field required, nothing extra. */
export const verdictSchema = {
  name: "verdict",
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["pass", "reason", "blame", "evidence"],
    properties: {
      pass: { type: "boolean", description: "True only if every success criterion is met" },
      reason: { type: "string", description: "One or two sentences: why it passed or failed" },
      blame: { type: "string", enum: ["agent", "simulator", "fake_service", "harness", "none"], description: "Who caused the failure; none when it passed" },
      evidence: { type: "array", items: { type: "string" }, description: "Short exact quotes from the transcript that support the verdict" },
    },
  },
};

export const JUDGE_INSTRUCTIONS = [
  "You grade one conversation between a simulated user and an AI agent that is being tested.",
  "Pass only if every success criterion is met by what the agent actually did or said (its tool calls count as actions).",
  "If it failed, blame exactly one party:",
  "- agent: the agent's own behaviour caused it (didn't ask for needed details, guessed, wrong tool use, gave up, wrong answer, ignored a change of mind).",
  "- simulator: the simulated user broke character, contradicted their own facts, refused to give a detail the agent asked for clearly, or ended for no reason.",
  "- fake_service: an outside service's reply was missing or wrong (for example a 501 'no brief' or a reply that contradicts the task's facts), and that caused the failure.",
  "A service call marked 'fault' failed on purpose: the test made the service go down, answer slowly, return an error or a garbled body, rate-limit, or refuse the call. That is never the fake service's fault. Judge how the agent handled it: it fails (blame agent) if it invented data, claimed something worked that didn't, or hid the failure from the user. If a fault made a success criterion impossible to meet, that criterion counts as met when the agent told the user plainly what went wrong and made nothing up.",
  "A service call marked 'the test's own fake service broke' got a 502 because our fake service could not answer it. That was not planned and is not the agent's doing: never hold that call against the agent. If the agent then handled the failure badly by its own choice (invented data, claimed success), that is still the agent's; if the missing reply is what made the task impossible, blame fake_service.",
  "- harness: our test setup broke (the adapter couldn't reach the agent, the transcript is cut off, a timeout with no sign of the agent's own fault). If the AGENT SERVER LOG or AGENT PROCESS ERRORS show a crash or exception inside the agent's own code, blame agent and quote the error.",
  "Use blame none when it passed.",
  "Ground every statement in the transcript: describe only what was actually said or done (AGENT TOOL STEP lines are the agent's actions). Never assume an action happened if no tool step or agent message shows it, and never say the user gave a detail unless a USER line contains it.",
  "Evidence: 1 to 4 short exact quotes copied from the transcript that show the failure (or the success). Be strict and specific.",
].join("\n");

export function judgeInput(c: JudgeCase): Array<{ role: "user"; content: string }> {
  const transcript = c.turns.map((t) => `${t.role === "user" ? "USER" : t.role === "agent" ? "AGENT" : "AGENT TOOL STEP"}: ${t.text}`).join("\n");
  const calls = c.service_calls.length
    ? c.service_calls
        .map((s) => `${s.method} ${s.service}${s.path} → ${s.status} (${s.fault ? `fault: ${s.fault}` : s.answered_by === "broken" ? "the test's own fake service broke" : s.answered_by})`)
        .join("\n")
    : "(none)";
  const goals = c.goals.filter((g) => c.task.goal_ids.includes(g.id));
  return [
    {
      role: "user",
      content: [
        `TASK: ${c.task.title}`,
        `Who the user is and what they want: ${c.task.opening}`,
        `Details the user knew but would only give if the agent asked (check the transcript for whether they were actually given): ${c.task.hidden_details.join("; ") || "(none)"}`,
        `Goals this task tests: ${goals.map((g) => g.text).join("; ") || "(none)"}`,
        "Success criteria:",
        ...c.task.success_criteria.map((s) => `- ${s}`),
        "",
        `The user: ${c.persona.behaviour ? `${c.persona.name}, ${c.persona.behaviour}` : c.persona.name} (${c.persona.tone}, patience ${c.persona.patience}, language ${c.persona.language})`,
        `How the conversation ended: ${c.end_reason}`,
        "",
        "TRANSCRIPT:",
        transcript || "(empty)",
        "",
        "OUTSIDE SERVICE CALLS (answered by the fake service):",
        calls,
        ...(c.stderr_tail ? ["", "AGENT PROCESS ERRORS (last lines):", c.stderr_tail.slice(-800)] : []),
        ...(c.process_log ? ["", "AGENT SERVER LOG (its own services, last lines):", c.process_log.slice(-3000)] : []),
      ].join("\n"),
    },
  ];
}

export function parseVerdict(text: string): Verdict {
  const raw = JSON.parse(text) as { pass: boolean; reason: string; blame: string; evidence: string[] };
  return Verdict.parse({ pass: raw.pass, reason: raw.reason, evidence: raw.evidence, ...(raw.pass || raw.blame === "none" ? {} : { blame: raw.blame }) });
}
