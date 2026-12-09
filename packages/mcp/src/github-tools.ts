// connect_github (SPEC §5.8): GitHub is settled on the laptop, first, before any computer is made, so a missing
// connection never makes the setup run again. It gives the link, then waits while the user finishes on GitHub (no
// "say done"), and says plainly when Runta itself can't see a repo the user did connect.
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { writeActivity } from "@agent-playground/core";
import { account, githubAccess, githubConnectRequest, githubRequestStatus } from "@agent-playground/runta";
import { z } from "zod";
import { playgroundArgs, playgroundOf, text } from "./args.ts";

const WITHOUT_PR = "If the user would rather test without a pull request, call setup_playground_computer with without_pr: true.";

export function registerGithubTools(server: McpServer) {
  server.registerTool(
    "connect_github",
    {
      title: "Connect GitHub for the pull request",
      description:
        "Run on the laptop when the user says start, after check_key and before setup_playground_computer. Checks Runta can reach this repo on GitHub (for the PR at the end). Not connected: returns a link; show it to the user in one line (their own browser, pick this repo), then call connect_github again with request_id, which waits while they finish there and checks again.",
      inputSchema: {
        ...playgroundArgs,
        request_id: z.string().optional().describe("The request from the first call: wait for the user to finish on GitHub, then check again"),
        wait_s: z.number().int().min(10).max(600).optional().describe("How long to wait for them (default 300)"),
      },
    },
    async ({ request_id, wait_s = 300, ...args }) => {
      const pg = playgroundOf(args);
      const acct = account();
      if (request_id) {
        // The link stays under YOUR MOVE (written with it on the first call) while this waits.
        const deadline = Date.now() + wait_s * 1000;
        let status = await githubRequestStatus(acct, request_id);
        while (status === "pending" && Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, 5000));
          status = await githubRequestStatus(acct, request_id);
        }
        if (status === "pending")
          return text({
            ok: false,
            waiting: true,
            next: `Not finished on GitHub yet. Ask the user if they need the link again (connect_github without request_id makes a new one), or wait longer (connect_github with request_id). ${WITHOUT_PR}`,
          });
      }
      const access = await githubAccess(acct, pg.repo);
      if (access.state === "connected") {
        writeActivity(pg.repo, { now: "GitHub is connected", why: `the fixes will come back as a pull request on ${access.repo.owner}/${access.repo.name}` });
        return text({ ok: true, repo: `${access.repo.owner}/${access.repo.name}`, next: "Call setup_playground_computer now." });
      }
      if (access.state === "no_remote")
        return text({
          ok: true,
          none: "this repo has no GitHub remote, so there is no pull request at the end",
          next: "Tell the user in one line, then call setup_playground_computer with without_pr: true.",
        });
      if (access.state === "stale" && request_id)
        return text({
          ok: false,
          stale: true,
          error: `GitHub says the connection went through, but Runta still points ${access.repo.owner}/${access.repo.name} at the old GitHub installation (removed when the app was uninstalled), so it can't read the repo. That is on Runta's side, not the user's.`,
          next: `Tell the user that in two lines. Ask with AskUserQuestion: "Go on without a pull request" (setup_playground_computer with without_pr: true; the fixes stay on the agent-playground branch on the playground computer) or "Try connecting again" (connect_github without request_id: on GitHub, remove the repo from the Runta app and add it back).`,
        });
      const { link, request_id: id } = await githubConnectRequest(acct, access.repo);
      writeActivity(pg.repo, {
        now: "Waiting for you: connect GitHub in your browser",
        why: "so the fixes come back to you as a pull request",
        link: { text: `Connect GitHub: in your own browser, pick only ${access.repo.owner}/${access.repo.name}`, url: link },
      });
      return text({
        ok: false,
        connect: true,
        link,
        request_id: id,
        next: `Show the user this link in one line: open it in their own browser (a passkey won't work in an embedded one) and pick only ${access.repo.owner}/${access.repo.name}. Then call connect_github with request_id: "${id}" at once: it waits while they finish. ${WITHOUT_PR}`,
      });
    },
  );
}
