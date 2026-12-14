import { describe, expect, it } from "vitest";
import { bootIfShutDown, type Account } from "./playground.ts";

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
    await expect(bootIfShutDown(acct("balance_exhausted"), shut.rt)).rejects.toThrow(/balance is used up/);
  });

  it("names any other reason Runta gives", async () => {
    const shut = computer("shutdown", async () => Promise.reject(new Error("runtime rt-1 entered error state")));
    await expect(bootIfShutDown(acct("host_unavailable"), shut.rt)).rejects.toThrow("Runta couldn't start it (host_unavailable): runtime rt-1 entered error state");
  });
});
