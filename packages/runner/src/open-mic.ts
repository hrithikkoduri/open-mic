// open-mic: the user's terminal entry point (SPEC §5.4, §7). Secrets are typed here, hidden, never in chat.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { hostOf, resolvePlayground } from "@open-mic/core";
import { keySecretName } from "@open-mic/core";
import {
  account,
  credentialsPath,
  endpointsFor,
  playersOf,
  agentComputerReady,
  pinnedAgentComputer,
  harnessLink,
  keyStatus,
  readAgentConfig,
  readPlan,
  readPrices,
  saveRuntaToken,
} from "@open-mic/runta";
import { claudeCodeProblem, claudeInstalled, installPlugin } from "./claude-setup.ts";
import { connect, list } from "./connect.ts";
import { checkRuntaToken } from "./key-flows.ts";
import { keysCommand } from "./keys-command.ts";
import { askForKey, RUNTA_DASHBOARD, runtaScreen } from "./onboarding.ts";
import { panelApp } from "./panel-app.ts";
import { runRound } from "./round.ts";
import { wakeClaude } from "./wake.ts";
import { openWindow } from "./window.ts";
import { codexInstalled, codexProblem, installCodexPlugin } from "./codex-setup.ts";
import { packageRoot, version } from "./package-root.ts";
import { toggleTabArgs } from "./window-look.ts";
import { bad, bold, link as linkText, next, ok, optional, table, tilde } from "./style.ts";

const commands: Record<string, string> = {
  setup: "add Open Mic to Claude Code (run again after an upgrade)",
  login: "sign in to Runta: walks you through making an account and an API key (hidden input)",
  "keys [name]": "in your agent's repo: store the LLM keys it needs, checked first (hidden input); a name replaces that one",
  status: "check you're signed in and which LLM keys are stored (never shows values)",
  list: "your playgrounds: status, rounds, pass rates, budget; type to search, Enter to connect",
  "connect [playground]": "open Claude Code on a playground's playground computer (picks if there are several)",
  "link [playground]": "print a playground's progress page link (it holds the secret token)",
  "app [playground]": "open this repo in the Open Mic desktop app (a studio in place of the terminal window)",
  logoff: "close the window; the run keeps going on Runta, and open-mic here comes back to it",
  "finish <playground>": "set a finished playground aside: bring its work and fixes home, delete its computers",
  shutdown: "end everything for this repo: delete its computers on Runta, the stored keys and sign-in, the window",
};
// Run by Open Mic itself, never by you, so they stay out of the help:
//   open-mic panel --repo <dir>   the live panel in the window's right pane
//   open-mic runner --repo <dir> --playground <name> --round <n> [--max-pairs <k>] [--token-saving]   one round (start_round launches it)
//   open-mic progress-page --repo <dir> --playground <name> [--port <n>]   the progress page (setup runs it on the playground computer)
//   open-mic keep-awake --repo <dir> --playground <name>     the idle watchdog (setup runs it on the playground computer)
//   open-mic sessions|open|studio|submit|doc|report-pdf|secrets --json  the desktop app's questions (app-bridge.ts, app-studio.ts, app-keys.ts)
const usage = [
  "usage: open-mic            in your agent's repo: the Open Mic window (Claude Code beside a live panel)",
  "       open-mic --codex    the same window with Codex instead of Claude Code",
  "       open-mic <command>",
  "",
  ...Object.entries(commands).map(([c, d]) => `  ${c.padEnd(22)} ${d}`),
].join("\n");

async function login() {
  console.log(runtaScreen(tilde(credentialsPath())));
  let computers = 0;
  const token = await askForKey("Runta API key", RUNTA_DASHBOARD, "Checking with Runta…", async (value) => {
    const r = await checkRuntaToken(value);
    computers = r.computers;
    return r.refused;
  });
  saveRuntaToken(token);
  console.log(`  ${ok(`Signed in to Runta · ${computers} computer${computers === 1 ? "" : "s"} in your account`)}`);
  console.log(next(`Go back to Claude Code and say you're signed in. It tells you when to run ${linkText("open-mic keys")} for your agent's LLM keys.`));
}

async function status() {
  const problem = await claudeCodeProblem(packageRoot());
  const claudeRow: [string, string, string] = problem ? ["Claude Code", bad("not ready"), `${problem}: run open-mic setup`] : ["Claude Code", ok("ready"), "Open Mic plugin on, tools answer"];
  let acct;
  try {
    acct = account();
  } catch {
    console.log(`\n  ${bold(`Open Mic ${version()}`)}\n`);
    console.log(table([claudeRow, ["Runta", bad("not signed in"), "run: open-mic login"]]));
    console.log("");
    return;
  }
  const tokenFrom = process.env.RUNTA_TOKEN ? "from RUNTA_TOKEN" : tilde(credentialsPath());
  // On the playground computer the Runta key reaches only its agent computer, so there is no computer list to read.
  const pinned = pinnedAgentComputer();
  const runtaRow: [string, string, string] = pinned
    ? ["Runta", ok("playground computer"), `this computer's key reaches only ${pinned.name}`]
    : await acct.runta.runtimes.list().then((rs): [string, string, string] => ["Runta", ok("signed in"), `${rs.length} computer${rs.length === 1 ? "" : "s"} · token ${tokenFrom}`]); // fails on a bad or revoked token
  let keyRows: Array<[string, string, string]> = [["LLM keys", optional("—"), "run open-mic status in your agent's repo to see them"]];
  if (existsSync("open-mic.yaml")) {
    let pg;
    try {
      pg = resolvePlayground(process.cwd());
    } catch {
      pg = undefined;
    }
    const endpoints = endpointsFor(readAgentConfig(process.cwd()), pg);
    const keys = await keyStatus(
      acct,
      endpoints.map((e) => e.name),
    );
    keyRows = endpoints.map((e) => [`${e.name} key`, keys[e.name] ? ok("stored") : bad("missing"), keys[e.name] ? `Runta secret ${keySecretName(e.name)}` : "run: open-mic keys"]);
  }
  console.log(`\n  ${bold(`Open Mic ${version()}`)}\n`);
  console.log(table([claudeRow, runtaRow, ...keyRows]));
  console.log("");
}

/** Adds Open Mic to Claude Code as a plugin (the MCP server and the skill), then checks Claude Code has it. Safe to run again after an upgrade. */
async function setup() {
  const claude = claudeInstalled();
  const codex = codexInstalled();
  if (!claude && !codex) {
    console.log(bad("Open Mic runs inside Claude Code or Codex, and neither is installed here."));
    console.log(`  Install Claude Code from ${bold("https://claude.com/claude-code")} or Codex from ${bold("https://developers.openai.com/codex")}, then run ${bold("open-mic setup")} again.\n`);
    process.exitCode = 1;
    return;
  }
  const added: string[] = [];
  if (claude) {
    installPlugin(packageRoot());
    const problem = await claudeCodeProblem(packageRoot());
    if (problem) {
      console.log(bad(`Installed in Claude Code, but the check failed: ${problem}.`));
      console.log(`  Run ${bold("open-mic setup")} again; if it fails the same way, that line is the error to report.\n`);
      process.exitCode = 1;
      return;
    }
    added.push("Claude Code");
  }
  if (codex) {
    installCodexPlugin(packageRoot());
    const problem = codexProblem();
    if (problem) {
      console.log(bad(`Installed in Codex, but the check failed: ${problem}.`));
      process.exitCode = 1;
      return;
    }
    added.push("Codex");
  }
  console.log(ok(`Added Open Mic ${version()} to ${added.join(" and ")}, and checked it: the plugin is on and its tools answer`));
  console.log(
    `\n  Next: in your agent's repo, run ${bold("open-mic")}${codex && claude ? ` (or ${bold("open-mic --codex")} to work with Codex)` : ""}. It opens ${added[0]} beside the Open Mic panel,`,
  );
  console.log(`  and it walks you through from there, starting with a free audit.\n`);
}

/** One round in this process; start_round launches it in the background and round_status reads its progress. */
async function runner() {
  const { values } = parseArgs({
    args: process.argv.slice(3),
    options: { repo: { type: "string" }, playground: { type: "string" }, round: { type: "string" }, "max-pairs": { type: "string" }, "token-saving": { type: "boolean" } },
  });
  if (!values.repo || !values.playground || !values.round) throw new Error("usage: open-mic runner --repo <dir> --playground <name> --round <n> [--max-pairs <k>]");
  const pg = resolvePlayground(values.repo, values.playground);
  const acct = account();
  const rt = await agentComputerReady(acct, pg);
  if (!rt) throw new Error(`no agent computer for playground ${pg.name}: run setup_agent_computer first`);
  const plan = readPlan(pg);
  const state = await runRound({
    playground: pg,
    round: Number(values.round),
    plan,
    prices: readPrices(values.repo),
    link: harnessLink(rt, readAgentConfig(values.repo), {
      patchRuntime: acct.rest.patchRuntime,
      hosts: endpointsFor(readAgentConfig(values.repo), pg).map((e) => hostOf(e)),
      players: playersOf(pg, plan),
    }),
    ...(values["max-pairs"] && { max_pairs: Number(values["max-pairs"]) }),
    ...(values["token-saving"] && { token_saving: true }),
  });
  const r = state.rounds.find((x) => x.n === Number(values.round))!;
  console.log(`round ${r.n} ${r.status}: core ${r.core_pass_rate ?? "-"}, fresh ${r.fresh_pass_rate ?? "-"}, $${r.usd.toFixed(4)}`);
  if (wakeClaude(pg, r)) console.log("nobody was waiting on the round: told Claude Code it is over");
}

/** The progress page link: read on the playground computer itself, or fetched from it when run on the laptop. */
async function link(playground: string | undefined) {
  const { localProgressLink, remoteProgressLink } = await import("@open-mic/runta");
  const local = localProgressLink();
  const found = local && (!playground || playground === local.playground) ? local : await remoteProgressLink(account(), resolvePlayground(process.cwd(), playground));
  console.log(`\n  ${bold(`Progress page · ${found.playground}`)}\n  ${found.url}\n\n  The link holds a secret token: share it only with people who should see this playground.\n`);
}

/** Serves the progress page until stopped; setup runs it under systemd on the playground computer. */
async function progressPage() {
  const { localProgressLink, PROGRESS_PORT } = await import("@open-mic/runta");
  const { startProgressServer } = await import("./progress-server.ts");
  const { values } = parseArgs({ args: process.argv.slice(3), options: { repo: { type: "string" }, playground: { type: "string" }, port: { type: "string" } } });
  if (!values.repo || !values.playground) throw new Error("usage: open-mic progress-page --repo <dir> --playground <name> [--port <n>]");
  const saved = localProgressLink();
  if (!saved) throw new Error("no progress page token on this computer: run setup_playground_computer");
  const server = await startProgressServer({ playground: resolvePlayground(values.repo, values.playground), token: saved.token, port: Number(values.port ?? PROGRESS_PORT) });
  console.log(`progress page for ${values.playground} on port ${server.port}`);
}

/** The idle watchdog; setup runs it under systemd on the playground computer (keep-awake.ts). */
async function keepAwakeCommand() {
  const { keepAwake } = await import("./keep-awake.ts");
  const { values } = parseArgs({ args: process.argv.slice(3), options: { repo: { type: "string" }, playground: { type: "string" } } });
  if (!values.repo || !values.playground) throw new Error("usage: open-mic keep-awake --repo <dir> --playground <name>");
  await keepAwake(resolvePlayground(values.repo, values.playground));
}

/** Opens the desktop app in this repo, on a playground when one is named. The app must be in Applications. */
function openApp(repo: string, playground?: string) {
  const r = spawnSync("open", ["-a", "Open Mic", "--args", repo, ...(playground ? [playground] : [])], { stdio: "ignore" });
  if (r.status === 0) return;
  console.log(`\n  The Open Mic app isn't installed. Build it from this package's apps/desktop (${bold("npx tauri build")}) and move ${bold("Open Mic.app")} to Applications.\n`);
  process.exitCode = 1;
}

/** The repo open-mic runs in (git's top folder), or undefined outside one. */
function gitRoot(): string | undefined {
  try {
    return execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return undefined;
  }
}

const [command, sub] = process.argv.slice(2);
/** Inside the open-mic window's Commands area: only commands that show what is going on (SPEC §5.10). */
const inOpenMicWindow = /\/open-mic,/.test(process.env.TMUX ?? "") && !process.argv.includes("--in-window") && command !== "panel" && command !== "runner";
const VIEW_COMMANDS = ["status", "list", "link", "view", "logoff", "shutdown", "help", "--help", "-h"];
const windowUsage = [
  "In this window, open-mic shows what is going on and lets you leave:",
  "",
  `  ${"status".padEnd(22)} signed in, which keys are stored, the playground computer`,
  `  ${"list".padEnd(22)} your playgrounds: status, rounds, pass rates, budget`,
  `  ${"link [playground]".padEnd(22)} the progress page link, to watch every conversation`,
  `  ${"view".padEnd(22)} back to the Run view tab (or click the title)`,
  `  ${"logoff".padEnd(22)} close this window; the run keeps going on Runta. Come back: open-mic in this folder`,
  `  ${"shutdown".padEnd(22)} end everything: delete the computers on Runta, the stored keys and sign-in`,
  "",
  "Everything else happens in Claude Code on the left and under YOUR MOVE in the Run view.",
].join("\n");
try {
  if (inOpenMicWindow && !VIEW_COMMANDS.includes(command ?? "")) {
    console.log(`\n${windowUsage}\n`);
    process.exitCode = command ? 1 : 0;
  } else if (inOpenMicWindow && ["help", "--help", "-h"].includes(command)) console.log(`\n${windowUsage}\n`);
  else if (command === "view" && inOpenMicWindow) {
    const session = execFileSync("tmux", ["display", "-p", "#{session_name}"], { encoding: "utf8" }).trim();
    execFileSync("tmux", toggleTabArgs(session)); // the Commands tab swaps back for the Run view
  } else if (command === "login") await login();
  else if (command === "status") await status();
  else if (command === "setup") await setup();
  else if (command === "runner") await runner();
  else if (command === "connect") await connect(sub?.startsWith("--") ? undefined : sub, process.argv.includes("--in-window"));
  else if (command === "list")
    await list(!inOpenMicWindow); // no picker in the window: it would open a second Claude Code
  else if (command === "link") await link(sub);
  else if (command === "logoff" || command === "shutdown") {
    const repo = gitRoot();
    if (!repo) throw new Error(`run open-mic ${command} in your agent's repo`);
    const leave = await import("./leave.ts");
    if (command === "logoff") leave.logoff(repo);
    else await leave.shutdown(repo, process.argv.includes("--yes"));
  } else if (command === "progress-page") await progressPage();
  else if (command === "keep-awake") await keepAwakeCommand();
  else if (command === "finish") await (await import("./finish.ts")).finish(gitRoot() ?? process.cwd(), sub?.startsWith("--") ? undefined : sub, process.argv.includes("--yes"));
  else if (command === "app") openApp(gitRoot() ?? process.cwd(), sub);
  else if (command === "keys") await keysCommand(process.argv.slice(3));
  else if (command === "repos" && process.argv.includes("--json")) await (await import("./app-github.ts")).reposJson();
  else if (command === "secrets" && process.argv.includes("--json")) await (await import("./app-keys.ts")).secretsJson();
  else if (command === "leave" && process.argv.includes("--json")) await (await import("./app-leave.ts")).leaveJson(gitRoot() ?? process.cwd());
  else if (command === "machine" && process.argv.includes("--json")) await (await import("./app-machine.ts")).machineJson();
  else if (command === "agents" && process.argv.includes("--json")) await (await import("./app-agents.ts")).agentsJson();
  else if (command === "sessions" && process.argv.includes("--json")) await (await import("./app-bridge.ts")).sessionsJson(gitRoot() ?? process.cwd());
  else if (command === "open" && process.argv.includes("--json")) await (await import("./app-bridge.ts")).openJson(gitRoot() ?? process.cwd());
  else if (command === "studio" && process.argv.includes("--json")) await (await import("./app-studio.ts")).studioJson(gitRoot() ?? process.cwd());
  else if (command === "submit" && process.argv.includes("--json")) await (await import("./app-studio.ts")).submitJson(gitRoot() ?? process.cwd());
  else if (command === "report-pdf" && process.argv.includes("--json")) await (await import("./app-studio.ts")).pdfJson(gitRoot() ?? process.cwd());
  else if (command === "doc" && process.argv.includes("--json")) await (await import("./app-studio.ts")).docJson(gitRoot() ?? process.cwd());
  else if (command === "panel") await panelApp(parseArgs({ args: process.argv.slice(3), options: { repo: { type: "string" } } }).values.repo ?? process.cwd());
  else if ((!command || command === "--codex") && gitRoot() && process.stdout.isTTY) await openWindow(gitRoot()!, command === "--codex" ? "codex" : undefined);
  else if (!command || ["help", "--help", "-h"].includes(command)) console.log(command ? usage : `${usage}\n\n  Run ${bold("open-mic")} in your agent's repo to open the Open Mic window.`);
  else {
    console.error(`open-mic ${command}: no such command\n\n${usage}`);
    process.exitCode = 1;
  }
} catch (err) {
  console.error(bad(`open-mic: ${(err as Error).message}`));
  process.exitCode = 1;
}
