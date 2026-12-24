import { expect, it } from "vitest";
import { moveText } from "./playground-list.ts";

it("reads what the coding agent waits for, and nothing when it waits for nothing or is still writing", () => {
  expect(moveText('{"text":"Confirm the plan","at":"2026-12-24T00:00:00Z"}')).toBe("Confirm the plan");
  expect(moveText("")).toBeUndefined();
  expect(moveText('{"text":"Conf')).toBeUndefined();
});
