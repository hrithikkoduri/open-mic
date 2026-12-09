// The simulated user (SPEC §5.4): one LLM call per turn, no tools. It plays a persona who wants a task done,
// knows some details only to share when asked, and ends the conversation itself.
import type { Persona, Task } from "@agent-playground/core";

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
    "- Before you end, check the last reply against everything you wanted, the things you go on to ask included. If something is missing, unclear or not yet asked, your next message says so or asks it: that is the conversation going on, not its end.",
    "- When what you wanted is done, say a short closing line and then, on its own final line, write END: satisfied",
    "- Never end a message that still asks for something, or says what you got isn't enough: send it without END and wait for the reply.",
    "- If you give up, say so in character and then, on its own final line, write END: gave_up",
  ].join("\n");
}

/** The conversation from the simulated user's side: the agent's lines are what it hears, its own lines are its replies. */
export function simulatedUserInput(lines: Line[]): Array<{ role: "user" | "assistant"; content: string }> {
  if (lines.length === 0) return [{ role: "user", content: "(The support chat has just opened. Write your first message.)" }];
  const input = lines.map((l) => ({ role: l.role === "agent" ? ("user" as const) : ("assistant" as const), content: l.text }));
  // The model writes the next user line, so the last message it sees must be the agent's.
  return input[0].role === "assistant" ? [{ role: "user", content: "(The support chat has just opened.)" }, ...input] : input;
}

/**
 * The check on a "satisfied" ending. The model playing the user often marks itself finished on a message that still
 * asks for something (seen live in 7 of 23 conversations: "NVDA only. Keep TSLA and the weekly digest." + END), which
 * cut the conversation before the agent could act. So a second, small question decides whether that last message
 * leaves anything open; if it does, the ending is dropped and the agent gets to answer.
 */
export const OPEN_REQUEST_INSTRUCTIONS =
  "Someone talking to an AI agent wrote the message below as their last one and marked the conversation as finished. Does the message still want something from the agent: a question, an instruction, a correction, a request to do or change something, or a complaint that something is missing or wrong? Answer open_request true if it does. A plain thanks, an acknowledgement, a summary of what they will do themselves, or a goodbye is false.";
export const OPEN_REQUEST_SCHEMA = {
  name: "last_message",
  schema: { type: "object", additionalProperties: false, required: ["open_request"], properties: { open_request: { type: "boolean" } } },
};
export const readOpenRequest = (text: string): boolean => {
  try {
    return (JSON.parse(text) as { open_request?: unknown }).open_request === true;
  } catch {
    return false; // unreadable: keep the ending the user's model chose
  }
};

export function parseSimulatedReply(text: string): { message: string; ending?: Ending } {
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
