// The apl window, mocked: a header bar, Claude Code on the left (drawn here; live it is the real thing), the real panel
// on the right, through every state. Keys: → / ← states, ? details, q quit. Run in a terminal: npx tsx probes/panel-mock.ts
import { panelKeys, renderPanel, type PanelView } from "../packages/runner/src/panel.ts";
import { bold, dim, tone } from "../packages/runner/src/style.ts";

const link = "https://8080-01a25c7e.runta.dev/?t=Xk3";
/** Claude Code's look: ⏺ for its words and tool calls, ⎿ under a tool call for its result, > for the user. */
const you = (s: string) => `${dim(">")} ${s}`;
const say = (s: string) => `${bold("⏺")} ${s}`;
const tool = (name: string, arg: string) => `${tone.pass("⏺")} ${bold(name)}${dim(`(${arg})`)}`;
const result = (s: string) => `  ${dim("⎿")}  ${dim(s)}`;

const states: Array<{ name: string; claude: string[]; view: PanelView }> = [
  {
    name: "Planning, not signed in",
    claude: [
      you("test my agent in agent playground"),
      "",
      say("I'll call this playground wrong-booking. It runs"),
      "  your agent on Runta, on a locked-down computer.",
      "",
      tool("start_playground", 'name: "wrong-booking"'),
      result("plan guide · audit.md found"),
      "",
      say("While I read the agent, sign in to Runta: the"),
      "  panel on the right runs it for you.",
    ],
    view: {
      playground: "wrong-booking",
      stage: "Plan",
      headline: "reading your agent",
      move: { yours: true, text: "Sign in to Runta. It walks you through a free account ($50 in credits) and an API key.", command: "apl login" },
      where: "your laptop",
    },
  },
  {
    name: "Keys",
    claude: [
      say("Your agent calls Parasail (LLM_BASE_URL,"),
      "  LLM_API_KEY) with parasail-deepseek-v4.1.",
      "",
      tool("Write", "agent-playground.yaml"),
      result("llm: parasail · openai-compatible"),
      "",
      say("Add the key: the panel runs apl keys. It checks"),
      "  the key and the model with Parasail first.",
    ],
    view: {
      playground: "wrong-booking",
      stage: "Keys",
      headline: "1 key needed",
      move: { yours: true, text: "Add your Parasail key. It's checked with Parasail, model included, before it's saved.", command: "apl keys" },
      where: "your laptop",
    },
  },
  {
    name: "Setting up the agent computer",
    claude: [tool("setup_agent_computer", 'playground: "wrong-booking"'), result("create the computer · 17s"), result("upload the repo · 2s"), result("install dependencies …")],
    view: {
      playground: "wrong-booking",
      stage: "Agent computer",
      headline: "about 2 min",
      move: { yours: false, text: "Nothing. Claude Code is setting up your agent's computer." },
      progress: { label: "Setup", done: 3, total: 7 },
      where: "your laptop",
    },
  },
  {
    name: "Hand-off",
    claude: [
      tool("setup_playground_computer", 'playground: "wrong-booking"'),
      result("14 steps · 64s · progress page ready"),
      "",
      say("The playground computer is ready. The rounds run"),
      "  there and keep going if you close this laptop.",
      "  Press c in the panel to move me there; this",
      "  conversation comes with me.",
    ],
    view: {
      playground: "wrong-booking",
      stage: "Rounds",
      headline: "ready to start",
      move: { yours: true, text: "Move Claude Code to the playground computer. This conversation comes with it.", command: "press c" },
      where: "your laptop",
      link,
    },
  },
  {
    name: "Rounds running",
    claude: [
      tool("start_round", "round: 2"),
      result("20 pairs · core 15 · fresh 5"),
      "",
      tool("round_status", "wait_s: 60"),
      result("pair 9 passed"),
      result("pair 10 failed · agent: booked NY950 before"),
      result("        Morgan chose"),
    ],
    view: {
      playground: "wrong-booking",
      stage: "Rounds",
      headline: "round 2 of 4",
      move: { yours: false, text: "Nothing. Claude Code runs round 2." },
      progress: { label: "Pairs", done: 10, total: 20 },
      metric: { label: "Pass", value: "42% → 70%", up: true },
      where: "the playground computer",
      failures: ["Booked NY950 before Morgan chose", "Cancelled PA441, the leg Morgan kept"],
      link,
    },
  },
  {
    name: "Claude Code asks you",
    claude: [
      say("Round 3: 92% of core pairs pass, above the 90%"),
      "  target, so the rounds are done.",
      "",
      say("Run the token-saving check? It costs about one"),
      "  round (~$0.40), and shows what Runta's token",
      "  saving would cut. Yes, or skip?",
    ],
    view: {
      playground: "wrong-booking",
      stage: "Rounds",
      headline: "done · 3 rounds",
      move: { yours: true, text: "Claude Code is asking you something. Answer it on the left." },
      metric: { label: "Pass", value: "42% → 92%", up: true },
      where: "the playground computer",
      link,
    },
  },
  {
    name: "PR ready",
    claude: [
      tool("Bash", "gh pr create --title …"),
      result("github.com/hrithikkoduri/airline-agent-playground/pull/3"),
      "",
      say("The pull request is open: three rounds of fixes,"),
      "  tested on Runta against simulated users.",
    ],
    view: {
      playground: "wrong-booking",
      stage: "PR",
      headline: "3 rounds · $2.10",
      move: { yours: true, text: "Review and merge the pull request.", command: "press l to open it" },
      metric: { label: "Pass", value: "42% → 92%", up: true },
      where: "the playground computer",
      link,
    },
  },
];

const visible = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "").length;
const pad = (s: string, n: number) => s + " ".repeat(Math.max(0, n - visible(s)));
const B = tone.line;

/** A rounded box with a title in its top border. */
function box(title: string, lines: string[], width: number, height: number): string[] {
  const top = `${B("╭─")} ${title} ${B("─".repeat(Math.max(0, width - visible(title) - 5)) + "╮")}`;
  const body = Array.from({ length: height - 2 }, (_, r) => `${B("│")}${pad(lines[r] ?? "", width - 2)}${B("│")}`);
  return [top, ...body, B(`╰${"─".repeat(width - 2)}╯`)];
}

/** Claude Code's input box at the bottom of its pane. */
function claudeInput(width: number): string[] {
  return [
    B(`╭${"─".repeat(width - 2)}╮`),
    `${B("│")} ${dim(">")} ${pad(dim('Try "how does the judge grade a pair?"'), width - 6)}${B("│")}`,
    B(`╰${"─".repeat(width - 2)}╯`),
    `  ${dim("? for shortcuts")}`,
  ];
}

let i = 0;
let details = false;

function draw() {
  const cols = process.stdout.columns ?? 140;
  const rows = process.stdout.rows ?? 36;
  const s = states[i];
  const panelW = 48;
  const leftW = Math.max(40, cols - panelW - 1);
  const bodyH = rows - 3; // header, footer, nav

  // Header bar: the mark, the playground, where Claude Code is
  const right = `Claude Code on ${s.view.where === "your laptop" ? "your laptop" : tone.pass("●") + " the playground computer"}  `;
  const left = ` ${tone.brand("◆")} ${bold("Agent Playground")}   ${tone.muted(`${s.view.playground} · ~/dev/airline-agent-playground`)}`;
  const header = tone.headerBg(pad(left, cols - visible(right)) + right);

  // Left pane: Claude Code, its conversation at the top and its input box at the bottom
  const inner = leftW - 2;
  const convo = ["", ...s.claude.map((l) => ` ${l}`)];
  const input = claudeInput(inner - 2).map((l) => ` ${l}`);
  const leftLines = [...convo, ...Array(Math.max(0, bodyH - 2 - convo.length - input.length)).fill(""), ...input];
  const claudeTitle = `${bold("Claude Code")} ${tone.muted(`· ${s.view.where}`)}`;
  const leftBox = box(claudeTitle, leftLines, leftW, bodyH);

  // Right pane: the panel
  const rightBox = box(`${tone.brand("◆")} ${bold("Playground")}`, renderPanel(s.view, { width: panelW - 2, details }), panelW, bodyH);

  const lines = [header, ...leftBox.map((l, r) => `${l} ${rightBox[r]}`)];
  const footer = ` ${pad(dim("ctrl-b ← → switch pane   ·   ctrl-b d leave (apl reopens it)"), leftW)} ${panelKeys(s.view, details)}`;
  const nav = dim(`  mock · state ${i + 1}/${states.length}: ${s.name}   → next   ← back   ? details   q quit`);
  process.stdout.write(`\x1b[H\x1b[2J${lines.join("\n")}\n${footer}\n${nav}`);
}

// MOCK_DUMP=1 prints every state (summary, then details) at 140×36 and exits: for looking at it without a terminal.
if (process.env.MOCK_DUMP) {
  Object.assign(process.stdout, { columns: 140, rows: 36 });
  for (const d of [false, true])
    for (i = 0; i < states.length; i++) {
      details = d;
      draw();
      process.stdout.write("\n\f\n");
    }
  process.exit(0);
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
