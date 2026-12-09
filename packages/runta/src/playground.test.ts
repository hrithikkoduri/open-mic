import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { computerName, parseComputerName, repoHash } from "./playground.ts";

describe("computer names", () => {
  it("name the role, repo folder, repo hash and playground, and split back", () => {
    const repo = join(mkdtempSync(join(tmpdir(), "open-mic-")), "Airline Agent-m5");
    const name = computerName("playground", { repo, name: "wrong-booking" });
    expect(name).toBe(`open-mic-playground-airline-agent-m5-${repoHash(repo)}--wrong-booking`);
    expect(parseComputerName(name)).toEqual({ role: "playground", repo_slug: "airline-agent-m5", repo_hash: repoHash(repo), playground: "wrong-booking" });
  });

  it("gives each playground of a repo its own computers", () => {
    const repo = mkdtempSync(join(tmpdir(), "open-mic-"));
    expect(computerName("agent", { repo, name: "a" })).not.toBe(computerName("agent", { repo, name: "b" }));
  });

  it("ignores other computers, including the old names without a playground", () => {
    expect(parseComputerName("open-mic-playground-airline-agent-m5-06ae59")).toBeUndefined();
    expect(parseComputerName("forest-factory")).toBeUndefined();
  });
});
