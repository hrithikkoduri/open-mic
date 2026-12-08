// The PR at the end, live: setup_playground_computer through the MCP (GitHub connected, repo bound, base branch
// recorded), then on the playground computer the PR step exactly as rounds_guide spells it out, with a stand-in
// report. Prints the PR, then closes it, deletes its branch and deletes the playground computer.
// Run: npx tsx probes/pr-from-playground.ts [repo] [playground]
import { execFileSync } from "node:child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { account, computerName, GITHUB_FILE, sh, type PlaygroundGithub, type RuntimeLike } from "@agent-playground/runta";
import { prSteps } from "../packages/mcp/src/rounds-guide.ts";

const repo = process.argv[2] ?? `${process.env.HOME}/dev/airline-agent-m5`;
const playground = process.argv[3] ?? "wrong-booking";
const t0 = Date.now();
const log = (what: string, value?: unknown) =>
  console.log(`[t+${((Date.now() - t0) / 1000).toFixed(0)}s] ${what}${value === undefined ? "" : `: ${typeof value === "string" ? value : JSON.stringify(value)}`}`);
const env = Object.fromEntries(Object.entries(process.env).filter(([k, v]) => k !== "RUNTA_TOKEN" && v !== undefined)) as Record<string, string>;
const client = new Client({ name: "pr-from-playground", version: "0" });
await client.connect(new StdioClientTransport({ command: "npx", args: ["tsx", new URL("../packages/mcp/src/server.ts", import.meta.url).pathname], env }));
const acct = account();
let rt: RuntimeLike | undefined;
let pr: string | undefined;
let gh: PlaygroundGithub | undefined;
try {
  const r = (await client.callTool({ name: "setup_playground_computer", arguments: { repo, playground } }, undefined, { timeout: 1_800_000 })) as {
    content: Array<{ text: string }>;
    isError?: boolean;
  };
  if (r.isError) throw new Error(r.content[0].text);
  const setup = JSON.parse(r.content[0].text) as { github: unknown; repo_path: string; branch: string };
  log("github", setup.github);
  rt = (await acct.runta.runtimes.list(["running"])).find((x) => x.name === computerName("playground", { repo, name: playground })) as unknown as RuntimeLike;
  gh = JSON.parse((await sh(rt, `cat ${GITHUB_FILE}`)).out) as PlaygroundGithub;
  log(
    "on the computer",
    (
      await sh(
        rt,
        `bash -lc 'command -v gh; [ "$GH_TOKEN" = runta-secret-stub ] && echo GH_TOKEN=stub; git -C ${setup.repo_path} remote get-url origin; git -C ${setup.repo_path} branch --show-current'`,
      )
    ).out
      .trim()
      .split("\n")
      .join(" | "),
  );

  // The PR step as the guide gives it to Claude, with a stand-in report.
  log("the guide's PR step", `\n${prSteps({ repo: setup.repo_path, name: playground }, gh)}`);
  const repoName = `${gh.owner}/${gh.name}`;
  const script = [
    `cd ${setup.repo_path}`,
    `printf '# Agent Playground report (stand-in)\\n\\nThis PR checks the PR step; safe to close.\\n' > AGENT_PLAYGROUND_REPORT.md`,
    "git add AGENT_PLAYGROUND_REPORT.md && git commit -qm 'agent-playground: report (stand-in)'",
    `git push -q -u origin ${setup.branch} 2>&1 | tail -2`,
    `gh label create tested-on-runta -R ${repoName} --color 5319E7 --description 'Tested and fixed against simulated users on Runta' 2>/dev/null || true`,
    `printf 'Tested and fixed on [Runta](https://runta.com) against simulated users.\\n\\n' > /tmp/apl-pr-body.md && cat AGENT_PLAYGROUND_REPORT.md >> /tmp/apl-pr-body.md`,
    `gh pr create -R ${repoName} --base ${gh.base_branch} --head ${setup.branch} --label tested-on-runta --title 'PR step check' --body-file /tmp/apl-pr-body.md 2>&1 | tail -1`,
  ].join(" && ");
  const out = await sh(rt, `bash -lc ${JSON.stringify(script)}`, 180);
  log("PR step", `exit ${out.code}: ${(out.out + out.err).trim()}`);
  pr = out.out.trim().split("\n").at(-1);
  if (pr?.startsWith("https://"))
    log(
      "PR as GitHub shows it",
      execFileSync(
        "gh",
        ["pr", "view", pr, "--json", "author,labels,title,baseRefName,headRefName", "-q", '"\\(.author.login) | \\(.title) | \\([.labels[].name] | join(",")) | \\(.headRefName) -> \\(.baseRefName)"'],
        { encoding: "utf8" },
      ).trim(),
    );
} finally {
  if (pr?.startsWith("https://"))
    log("cleanup", execFileSync("gh", ["pr", "close", pr, "--delete-branch", "--comment", "PR step check from Agent Playground: works. Closing."], { encoding: "utf8" }).trim());
  if (rt) {
    await rt.delete();
    log("deleted the playground computer (so the live run carries your real conversation)");
  }
  await client.close();
}
