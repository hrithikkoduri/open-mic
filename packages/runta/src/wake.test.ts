import { describe, expect, it, vi } from "vitest";

vi.mock("./playground-computer.ts", () => ({ startProgressPage: async () => "https://watch", startKeepAwake: async () => {} }));
import { bootIfShutDown, type Account } from "./playground.ts";
import { agentNote, wakePlayground } from "./wake.ts";

const acct = (errorCode?: string) => ({ rest: { api: async () => ({ data: { error_code: errorCode } }) } }) as unknown as Account;
const computer = (status: string, boot: () => Promise<void>) => {
  const calls: string[] = [];
  return { calls, rt: { id: "rt-1", cachedInfo: { status }, boot: () => (calls.push("boot"), boot()) } };
};

describe("bootIfShutDown", () => {
  it("boots a shut-down computer and leaves any other alone", async () => {
    const shut = computer("shutdown", async () => {});
    const running = computer("running", async () => {});
    await bootIfShutDown(acct(), shut.rt);
    await bootIfShutDown(acct(), running.rt);
    expect(shut.calls).toEqual(["boot"]);
    expect(running.calls).toEqual([]);
  });

  it("says the balance is used up when Runta's reason is balance_exhausted", async () => {
    const shut = computer("shutdown", async () => Promise.reject(new Error("runtime rt-1 entered error state")));
    await expect(bootIfShutDown(acct("balance_exhausted"), shut.rt)).rejects.toThrow(/credit is used up/);
  });

  it("names any other reason Runta gives", async () => {
    const shut = computer("shutdown", async () => Promise.reject(new Error("runtime rt-1 entered error state")));
    await expect(bootIfShutDown(acct("host_unavailable"), shut.rt)).rejects.toThrow("Runta couldn't start it: Runta's reason: host_unavailable.");
  });
});

describe("wakePlayground", () => {
  const name = "open-mic-playground-dexter-aaaaaa--trusted-research";
  const make = (status: string, boot: () => Promise<void> = async () => {}) => {
    const calls: string[] = [];
    return {
      calls,
      rt: {
        id: `rt-${status}`,
        name,
        cachedInfo: { status },
        boot: () => (calls.push("boot"), boot()),
        updateIdleSuspendAfterSecs: async () => {},
        exec: async (cmd: string) => (calls.push(cmd.slice(0, 20)), { exitCode: 0, stdoutText: "/work/dexter\n", stderrText: "" }),
        files: { upload: async () => {} },
      },
    };
  };

  it("starts the playground computer even when Runta refuses the agent computer", async () => {
    const playground = make("shutdown");
    const agent = { ...make("shutdown", async () => Promise.reject(new Error("the assigned worker has no available compute capacity"))).rt, name: name.replace("playground", "agent") };
    const acct = { runta: { runtimes: { list: async () => [agent] } }, rest: { api: async () => ({ data: {} }) } } as unknown as Account;
    const result = await wakePlayground(acct, playground.rt as never).catch((e) => e);
    expect(playground.calls[0]).toBe("boot");
    expect(result.agent?.state).toBe("off");
    expect(agentNote(result)).toMatch(/no room/);
  });
});
