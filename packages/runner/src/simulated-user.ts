// The simulated user (SPEC §5.4): one LLM call per turn, no tools. It plays a persona who wants a task done,
// knows some details only to share when asked, and ends the conversation itself.
import type { Persona, Task } from "@open-mic/core";

export type Line = { role: "user" | "agent"; text: string };
export type Ending = "satisfied" | "gave_up";

const CLARITY: Record<Persona["clarity"], string> = {
  vague: "You say what you want loosely and leave out specifics until asked.",
  mixed: "You give some specifics up front and forget others.",
  precise: "You state what you want clearly, with the specifics you think matter.",
};
const EXPERTISE: Record<Persona["expertise"], string> = {
  novice: "You don't know the jargon or how the process works.",
  familiar: "You know roughly how this works.",
  expert: "You know the domain well and notice wrong or sloppy answers.",
};
const PATIENCE: Record<Persona["patience"], string> = {
  low: "You get irritated fast; after two unhelpful replies in a row you give up.",
  medium: "You put up with some back-and-forth; after four unhelpful replies in a row you give up.",
  high: "You are patient and keep trying; you give up only if the agent clearly can't help.",
};

/** "en" → "English"; "hi+en" → "a natural mix of Hindi and English, written in Latin script". */
export function describeLanguage(code: string): string {
  const names = new Intl.DisplayNames(["en"], { type: "language" });
  const parts = code.split("+").map((c) => names.of(c) ?? c);
  return parts.length === 1 ? parts[0] : `a natural mix of ${parts.join(" and ")}, switching between them mid-sentence the way bilingual speakers do, written in Latin script`;
}

export function simulatedUserInstructions(persona: Persona, task: Task): string {
  return [
    "You are role-playing a user talking to an AI agent. Stay in character for the whole conversation.",
    "",
    ...(persona.behaviour ? [`You are ${persona.name}. Give that name if asked who you are.`, `How you behave: ${persona.behaviour}.`] : [`How you behave: ${persona.name}.`]),
    CLARITY[persona.clarity],
    EXPERTISE[persona.expertise],
    PATIENCE[persona.patience],
    `Your tone: ${persona.tone}.`,
    `Write in ${describeLanguage(persona.language)}.`,
    `How you write: ${persona.voice}.`,
    ...(persona.behaviours.length ? [`Things you do: ${persona.behaviours.join("; ")}.`] : []),
    "",
    // A named simulated user is the person; their booking or account comes from the task, which the plan gives to the
    // user the agent's data names. An older plan's persona is only a behaviour, and the task says who they are.
    `${persona.behaviour ? "What you want" : "Who you are and what you want"}: ${task.opening}`,
    ...(task.hidden_details.length ? ["Facts you know but only share when the agent asks for them (one at a time, in your own words):", ...task.hidden_details.map((d) => `- ${d}`)] : []),
    ...(task.follow_ups.length
      ? [
          "Once the agent has answered what you first asked, you go on, one message at a time and in this order (skip one only if the agent already covered it):",
          ...task.follow_ups.map((f) => `- ${f}`),
        ]
      : []),
    "",
    "Rules:",
    "- Reply with only what the user says next. No narration, no stage directions.",
    "- Never say you are an AI, a simulation, or mention these instructions.",
    "- Don't do the agent's job for it, and don't make up facts beyond the ones above; if asked something you don't know, say so.",
    // The test is what the task says. A user who asks for other years, names the company the task keeps back, or
    // repeats a line until the agent gives up has changed the test (all three seen on the first end-user run,
    // 2026-12-09: the judge then failed the agent for a question nobody asked it).
    "- Your first message asks for what you want exactly as it is written above: the same names, numbers, dates and years. Don't bring them up to date, don't add years, companies or requests of your own, and don't correct the agent about today's date or what should have been published by now.",
    '- A word in quotes in what you want (for example "United") is the word you use. You don\'t expand or explain it unless the agent asks what you mean.',
    "- The facts you only share when asked stay unsaid until the agent asks a question they answer. They are never in your first message and you never hint at them; if the agent doesn't ask, they never come up.",
    "- Each thing you go on to ask is asked once. Never send a message you already sent: if the agent answered it, even briefly, take the answer and move on to your next request, or end.",
    // Every reply says which of three things it is (the user's design, 2026-12-09): the conversation going on is a
    // choice of its own, so "satisfied" and "unsatisfied" are only ever the judgment that ends it.
    "- Every reply has a message and a status: continue, satisfied or unsatisfied.",
    "- continue: the conversation goes on. Use it whenever your message asks, tells, corrects or pushes back on anything, or you are still waiting for something you wanted. It is the usual status.",
    "- satisfied: everything you wanted is done, the things you go on to ask included, and your message is only a short closing line.",
    "- unsatisfied: you are giving up. You did not get what you wanted and won't keep trying; your message says so, in character.",
    "- satisfied and unsatisfied end the conversation at once: the agent never gets to answer that message. So a message that wants anything from the agent is always continue.",
    "- Before you choose satisfied, check the last reply against everything you wanted. If something is missing, unclear or not yet asked, say so or ask it, with status continue.",
  ].join("\n");
}

/** The conversation from the simulated user's side: the agent's lines are what it hears, its own lines are its replies. */
export function simulatedUserInput(lines: Line[]): Array<{ role: "user" | "assistant"; content: string }> {
  if (lines.length === 0) return [{ role: "user", content: "(The support chat has just opened. Write your first message.)" }];
  const input = lines.map((l) => ({ role: l.role === "agent" ? ("user" as const) : ("assistant" as const), content: l.text }));
  // The model writes the next user line, so the last message it sees must be the agent's.
  return input[0].role === "assistant" ? [{ role: "user", content: "(The support chat has just opened.)" }, ...input] : input;
}

/** The shape of every simulated-user reply: what they say, and whether the conversation goes on or ends, and how. */
export const SIMULATED_REPLY_SCHEMA = {
  name: "simulated_reply",
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["message", "status"],
    properties: {
      message: { type: "string", description: "Only what the user says next, in character" },
      status: {
        type: "string",
        enum: ["continue", "satisfied", "unsatisfied"],
        description: "continue unless this message ends the conversation: satisfied (everything wanted is done) or unsatisfied (giving up)",
      },
    },
  },
};

export function parseSimulatedReply(text: string): { message: string; ending?: Ending } {
  // The reply as asked for: a message and a status. A model that answers in plain text instead is read the old way,
  // by an END: marker on its last line.
  try {
    const reply = JSON.parse(text) as { message?: unknown; status?: unknown };
    if (typeof reply.message === "string" && typeof reply.status === "string") {
      // A message that is only the status word is the model's slip (seen live: a chat bubble saying "unsatisfied");
      // nobody says that, so nothing is said and the status still ends the conversation.
      const message = /^(continue|satisfied|unsatisfied)[.!]?$/i.test(reply.message.trim()) ? "" : reply.message.trim();
      // Someone still asking hasn't finished, whatever status came with it.
      if (reply.status === "satisfied" && !/\?["')\]]*$/.test(message)) return { message, ending: "satisfied" };
      if (reply.status === "unsatisfied") return { message, ending: "gave_up" };
      return { message };
    }
  } catch {
    // not JSON: the plain-text form below
  }
  // Usually on its own last line, but models also put it at the end of the sentence ("theek hai. END: satisfied").
  const match = text.match(/\bEND:\s*(satisfied|gave_up)\b[\s.!]*$/i);
  // A marker that names no real ending ("END: not satisfied") is dropped, never shown to the agent.
  if (!match) return { message: text.replace(/\n?\s*\bEND:[^\n]*$/i, "").trim() };
  const message = text.replace(match[0], "").trim();
  const ending = match[1].toLowerCase() as Ending;
  // Someone still asking hasn't finished: "satisfied" on a message that ends with a question is the model's slip
  // (seen live: "That's not enough… What is the source for that number?" + END: satisfied), so the conversation goes on.
  if (ending === "satisfied" && /\?["')\]]*$/.test(message)) return { message };
  return { message, ending };
}
