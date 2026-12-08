// The apl window, mocked: a stand-in for Claude Code on the left, the real panel on the right, through every state.
// Keys: → or n next state, ← or p previous, ? details, q quit. Run in a terminal: npx tsx probes/panel-mock.ts
import { renderPanel, type PanelView } from "../packages/runner/src/panel.ts";

const link = "https://8080-01a25c7e.runta.dev/?t=Xk3…";
const states: Array<{ name: string; claude: string[]; view: PanelView }> = [
  {
    name: "Planning, not signed in",
    claude: ["> test my agent in agent playground", "", "I'll call this playground wrong-booking.", "It runs your agent on Runta. While I read", "the agent, sign in: run apl login in a", "terminal…"],
    view: {
      playground: "wrong-booking",
      stage: "Plan",
      headline: "Plan · reading your agent",
      move: { yours: true, text: "Sign in to Runta. It walks you through a free account and an API key.", command: "apl login" },
      where: "your laptop",
    },
  },
  {
    name: "Keys",
    claude: ["Your agent calls Parasail with", "parasail-deepseek-v4.1 (LLM_BASE_URL,", "LLM_API_KEY). I've written that into", "agent-playground.yaml.", "", "Run apl keys to add the key."],
    view: {
      playground: "wrong-booking",
      stage: "Keys",
      headline: "Keys · 1 needed",
      move: { yours: true, text: "Add your Parasail key. It's checked with Parasail, with the model, before it's saved.", command: "apl keys" },
      where: "your laptop",
    },
  },
  {
    name: "Setting up the agent computer",
    claude: ["Setting up the agent computer…", "", "  ✓ create the computer", "  ✓ upload the repo", "  ● install dependencies"],
    view: {
      playground: "wrong-booking",
      stage: "Agent computer",
      headline: "Agent computer · 3 of 7 steps",
      move: { yours: false, text: "Nothing. Claude Code is setting up your agent's computer, about 2 minutes." },
      where: "your laptop",
    },
  },
  {
    name: "Hand-off",
    claude: ["The playground computer is ready.", "From here the rounds run there, and keep", "going if you close this laptop."],
    view: {
      playground: "wrong-booking",
      stage: "Rounds",
      headline: "Rounds · ready to start",
      move: { yours: true, text: "Move Claude Code to the playground computer. Your conversation comes with it.", command: "press c" },
      where: "your laptop",
      link,
    },
  },
  {
    name: "Rounds running",
    claude: ["Round 2 is running: 20 pairs.", "Pair 9 passed. Pair 10 failed: the agent", "booked NY950 before Morgan chose."],
    view: {
      playground: "wrong-booking",
      stage: "Rounds",
      headline: "Round 2 of 4 · 10 of 20 pairs",
      move: { yours: false, text: "Nothing. Claude Code is running round 2." },
      number: { label: "Pass rate", value: "42% → 70%" },
      where: "the playground computer",
      failures: ["Booked NY950 before Morgan chose", "Cancelled PA441, the leg Morgan kept"],
      link,
    },
  },
  {
    name: "Claude Code asks you",
    claude: ["Round 3 passes 90% of core pairs.", "", "Run the token-saving check? It costs", "about one round (~$0.40). (yes / skip)"],
    view: {
      playground: "wrong-booking",
      stage: "Rounds",
      headline: "Rounds · done, 3 of 4",
      move: { yours: true, text: "Claude Code is asking you something. Answer it on the left." },
      number: { label: "Pass rate", value: "42% → 92%" },
      where: "the playground computer",
      link,
    },
  },
  {
    name: "PR ready",
    claude: ["The pull request is open:", "github.com/hrithikkoduri/airline…/pull/3", "", "Tested and fixed on Runta against", "simulated users."],
    view: {
      playground: "wrong-booking",
      stage: "PR",
      headline: "Done · 3 rounds · $2.10",
      move: { yours: true, text: "Review and merge the pull request.", command: "press l to open it" },
      number: { label: "Pass rate", value: "42% → 92%" },
      where: "the playground computer",
      link,
    },
  },
];

const visible = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "").length;
const pad = (s: string, n: number) => s + " ".repeat(Math.max(0, n - visible(s)));
let i = 0;
let details = false;

function draw() {
  const cols = process.stdout.columns ?? 120;
  const rows = process.stdout.rows ?? 32;
  const panelW = 40;
  const leftW = Math.max(30, cols - panelW - 3);
  const s = states[i];
  const panel = renderPanel(s.view, { width: panelW, details });
  const left = ["", `  \x1b[2mClaude Code\x1b[0m`, "", ...s.claude.map((l) => `  ${l}`)];
  const height = rows - 2;
  const lines: string[] = [];
  lines.push(`\x1b[2m┌${"─".repeat(leftW)}┬${"─".repeat(panelW)}┐\x1b[0m`);
  for (let r = 0; r < height - 2; r++) lines.push(`\x1b[2m│\x1b[0m${pad((left[r] ?? "").slice(0, leftW + 20), leftW)}\x1b[2m│\x1b[0m${pad(panel[r] ?? "", panelW)}\x1b[2m│\x1b[0m`);
  lines.push(`\x1b[2m└${"─".repeat(leftW)}┴${"─".repeat(panelW)}┘\x1b[0m`);
  process.stdout.write(`\x1b[H\x1b[2J${lines.join("\n")}\n\x1b[2m  state ${i + 1}/${states.length}: ${s.name}    → next   ← back   ? details   q quit\x1b[0m`);
}

process.stdin.setRawMode(true);
process.stdin.resume();
process.stdin.setEncoding("utf8");
process.stdout.write("\x1b[?1049h\x1b[?25l");
process.stdin.on("data", (k: string) => {
  if (k === "q" || k === "\u0003") {
    process.stdout.write("\x1b[?25h\x1b[?1049l");
    process.exit(0);
  }
  if (k === "\x1b[C" || k === "n") i = Math.min(states.length - 1, i + 1);
  if (k === "\x1b[D" || k === "p") i = Math.max(0, i - 1);
  if (k === "?") details = !details;
  draw();
});
process.stdout.on("resize", draw);
draw();
