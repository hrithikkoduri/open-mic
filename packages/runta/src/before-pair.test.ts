import { AgentConfig } from "@agent-playground/core";
import { describe, expect, it } from "vitest";
import { beforePair, BeforePairFailure } from "./before-pair.ts";
import type { RuntimeLike } from "./shell.ts";

const config = AgentConfig.parse({
  adapter: "python a.py",
  llm: [{ provider: "openai", host: "api.openai.com", env: "OPENAI_API_KEY" }],
  start: [{ name: "backend", run: "uvicorn main:app", ready: "curl -sf localhost:8000/health" }],
});

/** A fake agent computer: the backend is up or down, and comes back on restart only if `restartWorks`. */
function fakeComputer({ up, restartWorks = true, prepareFails = false }: { up: boolean; restartWorks?: boolean; prepareFails?: boolean }) {
  const ran: string[] = [];
  let backendUp = up;
  const rt: RuntimeLike = {
    id: "rt1",
    exec: async (cmd) => {
      const c = Array.isArray(cmd) ? cmd.join(" ") : String(cmd);
      ran.push(c);
      const ok = (stdoutText = "") => ({ exitCode: 0, stdoutText, stderrText: "" });
      if (c.includes("curl -sf localhost:8000/health")) return backendUp ? ok() : { exitCode: 7, stdoutText: "", stderrText: "" };
      if (c.includes("journalctl -u apl-start-backend")) return ok("Traceback ... AttributeError: boom");
      if (c.includes("systemd-run --unit=apl-start-backend")) {
        backendUp = restartWorks;
        return ok();
      }
      if (c.includes("load-fixtures")) return prepareFails ? { exitCode: 1, stdoutText: "", stderrText: "no such table: bookings" } : ok();
      return ok();
    },
    files: { write: async () => {}, upload: async () => {} },
    egress: { setPolicy: async () => ({}) },
    updateIdleSuspendAfterSecs: async () => ({}),
    delete: async () => {},
  };
  return { rt, ran };
}

describe("beforePair", () => {
  it("does nothing when everything is up and there is nothing to prepare", async () => {
    expect(await beforePair(fakeComputer({ up: true }).rt, config)).toEqual([]);
  });

  it("restarts a crashed service and reports it with the log from before the restart", async () => {
    const { rt, ran } = fakeComputer({ up: false });
    const notes = await beforePair(rt, config);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ what: "restarted", service: "backend" });
    expect(notes[0].detail).toContain("AttributeError: boom");
    expect(ran.some((c) => c.includes("systemd-run --unit=apl-start-backend"))).toBe(true);
  });

  it("fails with the log when a restart doesn't bring the service back", async () => {
    await expect(beforePair(fakeComputer({ up: false, restartWorks: false }).rt, config, undefined, 2)).rejects.toThrow(BeforePairFailure);
  });

  it("runs the task's prepare command, and fails with its output when it fails", async () => {
    expect(await beforePair(fakeComputer({ up: true }).rt, config, { id: "t1", prepare: "python load-fixtures.py" })).toEqual([{ what: "prepared", detail: "python load-fixtures.py" }]);
    await expect(beforePair(fakeComputer({ up: true, prepareFails: true }).rt, config, { id: "t1", prepare: "python load-fixtures.py" })).rejects.toThrow("no such table: bookings");
  });
});
