import { describe, expect, it } from "vitest";
import { filesOpened } from "./app-studio.ts";

const read = (file_path: string) => JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", name: "Read", input: { file_path } }] } });

describe("the files opened while an agent is read", () => {
  it("are the repo's own, once each, and a half-written line is skipped", () => {
    const log = [read("/r/README.md"), read("/r/src/agent.ts"), read("/r/README.md"), read("/elsewhere/x.ts"), read("/r2/y.ts"), read("/r/src/late.ts").slice(0, -4)].join("\n");
    expect(filesOpened(log, "/r")).toEqual(["README.md", "src/agent.ts"]);
  });
});
