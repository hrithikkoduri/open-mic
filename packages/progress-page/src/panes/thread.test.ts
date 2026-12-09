import { describe, expect, it } from "vitest";
import { againstTheMood } from "./thread.ts";

describe("a verdict that goes against how the user left", () => {
  it("says the rules decide, when an unhappy user's test passed", () => {
    expect(againstTheMood(true, "user_gave_up", "Dev")).toBe("Dev left unsatisfied and it still passed: a test is graded on its rules, not on whether the user was pleased.");
  });

  it("says the same the other way round", () => {
    expect(againstTheMood(false, "user_satisfied", "Rosa")).toContain("Rosa left satisfied and it still failed");
  });

  it("says nothing when the two agree, or the conversation ended some other way", () => {
    expect(againstTheMood(true, "user_satisfied", "Dev")).toBeUndefined();
    expect(againstTheMood(false, "user_gave_up", "Dev")).toBeUndefined();
    expect(againstTheMood(true, "max_turns", "Dev")).toBeUndefined();
  });
});
