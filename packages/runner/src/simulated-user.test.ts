import { Persona, Task } from "@agent-playground/core";
import { describe, expect, it } from "vitest";
import { describeLanguage, parseSimulatedReply, simulatedUserInput, simulatedUserInstructions } from "./simulated-user.ts";

const persona = Persona.parse({
  id: "angry-hinglish",
  name: "Angry traveller",
  clarity: "vague",
  expertise: "novice",
  patience: "low",
  tone: "angry",
  language: "hi+en",
  behaviours: ["changes the seat they want halfway"],
  voice: "short, lots of question marks",
});
const task = Task.parse({
  id: "change-seat",
  title: "Change my seat",
  goal_ids: ["seat-change"],
  opening: "I want to change my seat",
  hidden_details: ["confirmation LL0EZ6", "wants 23A"],
  success_criteria: ["Seat changed to 23A"],
});

describe("a task with follow-ups", () => {
  it("has the user go on after the first answer, and check the reply before ending", () => {
    const text = simulatedUserInstructions(persona, Task.parse({ ...task, follow_ups: ["asks where that number came from", "then wants last year's too"] }));
    expect(text).toContain("Once the agent has answered what you first asked, you go on, one message at a time and in this order");
    expect(text).toContain("- asks where that number came from\n- then wants last year's too");
    expect(text).toContain("Before you end, check the last reply against everything you wanted");
    expect(simulatedUserInstructions(persona, task)).not.toContain("you go on, one message at a time");
  });
});

describe("a named simulated user", () => {
  it("is told who they are and how they behave, and gets what they want from the task", () => {
    const text = simulatedUserInstructions(
      Persona.parse({ id: "priya", name: "Priya Shah", behaviour: "Curt and impatient", clarity: "precise", expertise: "familiar", patience: "low", voice: "short" }),
      task,
    );
    expect(text).toContain("You are Priya Shah. Give that name if asked who you are.");
    expect(text).toContain("How you behave: Curt and impatient.");
    expect(text).toContain("What you want: I want to change my seat");
    expect(text).not.toContain("Who you are and what you want");
  });
});

describe("simulatedUserInstructions", () => {
  const text = simulatedUserInstructions(persona, task);
  it("carries the persona, the goal and the hidden details", () => {
    expect(text).toContain("Angry traveller");
    expect(text).toContain("after two unhelpful replies in a row you give up");
    expect(text).toContain("Your tone: angry.");
    expect(text).toContain("a natural mix of Hindi and English");
    expect(text).toContain("changes the seat they want halfway");
    expect(text).toContain("Who you are and what you want: I want to change my seat");
    expect(text).toContain("- confirmation LL0EZ6");
  });
  it("says how to end", () => {
    expect(text).toContain("END: satisfied");
    expect(text).toContain("END: gave_up");
  });
});

describe("describeLanguage", () => {
  it("names single languages and describes mixes", () => {
    expect(describeLanguage("en")).toBe("English");
    expect(describeLanguage("es")).toBe("Spanish");
    expect(describeLanguage("hi+en")).toMatch(/^a natural mix of Hindi and English/);
  });
});

describe("simulatedUserInput", () => {
  it("opens the chat when nothing has been said", () => {
    expect(simulatedUserInput([])).toEqual([{ role: "user", content: "(The support chat has just opened. Write your first message.)" }]);
  });
  it("flips roles: the agent's lines are what the simulated user hears", () => {
    expect(
      simulatedUserInput([
        { role: "user", text: "seat change pls??" },
        { role: "agent", text: "Sure, what's your confirmation number?" },
      ]),
    ).toEqual([
      { role: "user", content: "(The support chat has just opened.)" },
      { role: "assistant", content: "seat change pls??" },
      { role: "user", content: "Sure, what's your confirmation number?" },
    ]);
  });
});

describe("parseSimulatedReply", () => {
  it("finds the ending and strips it from the message", () => {
    expect(parseSimulatedReply("ok thanks bye\nEND: satisfied")).toEqual({ message: "ok thanks bye", ending: "satisfied" });
    expect(parseSimulatedReply("forget it yaar, useless\n END: gave_up ")).toEqual({ message: "forget it yaar, useless", ending: "gave_up" });
  });
  it("finds the ending at the end of a sentence too", () => {
    expect(parseSimulatedReply("theek hai. END: satisfied")).toEqual({ message: "theek hai.", ending: "satisfied" });
  });
  it("doesn't end on a question: the user is still asking, whatever the marker says", () => {
    expect(parseSimulatedReply("That's not enough. What is the source for the $1,284.6M number?\nEND: satisfied")).toEqual({
      message: "That's not enough. What is the source for the $1,284.6M number?",
    });
    expect(parseSimulatedReply("Why bother?\nEND: gave_up")).toEqual({ message: "Why bother?", ending: "gave_up" }); // giving up on a question is still giving up
  });
  it("drops a marker that names no real ending, so the agent never sees it", () => {
    expect(parseSimulatedReply("That is not enough.\nEND: not satisfied")).toEqual({ message: "That is not enough." });
  });
  it("leaves a normal reply alone", () => {
    expect(parseSimulatedReply("LL0EZ6, and I want 23A")).toEqual({ message: "LL0EZ6, and I want 23A" });
  });
});
