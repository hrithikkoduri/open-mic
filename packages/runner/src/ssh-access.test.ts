import { describe, expect, it } from "vitest";
import { sshArgs } from "./ssh-access.ts";

describe("sshArgs", () => {
  const args = sshArgs("01a2-id", "/cfg/ssh_ed25519", "/cfg/ssh_known_hosts", "bash -lc 'tmux new-session -A -s open-mic'");
  it("reaches the computer by its id on Runta's ssh gateway, with a terminal", () => {
    expect(args.slice(-3)).toEqual(["-t", "01a2-id@ssh.runta.com", "bash -lc 'tmux new-session -A -s open-mic'"]);
    expect(args.join(" ")).toContain("-p 443");
  });
  it("offers only Open Mic's key and trusts only Runta's pinned host key", () => {
    const line = args.join(" ");
    expect(line).toContain("-i /cfg/ssh_ed25519 -o IdentitiesOnly=yes");
    expect(line).toContain("UserKnownHostsFile=/cfg/ssh_known_hosts -o StrictHostKeyChecking=yes");
  });
});
