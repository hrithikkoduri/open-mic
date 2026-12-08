// Arguments and replies shared by the MCP tools.
import { resolvePlayground, type PlaygroundRef } from "@agent-playground/core";
import { z } from "zod";

export const repoArg = { repo: z.string().describe("Absolute path to the agent's repo root (defaults to the current folder)").optional() };

export const playgroundArgs = {
  ...repoArg,
  playground: z.string().describe("The playground's name, like wrong-booking (defaults to the repo's only playground)").optional(),
};

/** The playground a tool call means (errors say what to pass). */
export const playgroundOf = ({ repo, playground }: { repo?: string; playground?: string }): PlaygroundRef => resolvePlayground(repo ?? process.cwd(), playground);

export const text = (value: unknown, isError = false) => ({ content: [{ type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }], isError });
