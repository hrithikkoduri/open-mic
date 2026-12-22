import { describe, expect, it } from "vitest";
import { startProblem } from "./start-errors.ts";

describe("startProblem", () => {
  it("says the credit is used up", () => {
    expect(startProblem("balance_exhausted")).toMatch(/credit is used up/);
  });
  it("says Runta has no room, from the refusal's own text", () => {
    expect(startProblem(undefined, "the assigned worker has no available compute capacity; retry when capacity is available")).toMatch(/no room/);
  });
  it("names any other reason, and nothing when there is none", () => {
    expect(startProblem("host_unavailable")).toBe("Runta's reason: host_unavailable");
    expect(startProblem()).toBeUndefined();
  });
});
