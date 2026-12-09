// How the openmic window looks (SPEC §5.10): a three-row header with the microphone mark and OPEN MIC in a small
// pixel font (OPEN white, MIC spotlight yellow), where Claude Code runs on the right of it, one grey divider, and
// titled panes: Claude Code, Run view, Commands. Pure, so it can be tested.

/** A 4×5 pixel font (the usual size for readable pixel text), drawn two pixel rows per text row: three text rows. */
const FONT: Record<string, string[]> = {
  A: [".##.", "#..#", "####", "#..#", "#..#"],
  G: [".###", "#...", "#.##", "#..#", ".###"],
  E: ["####", "#...", "###.", "#...", "####"],
  N: ["#..#", "##.#", "#.##", "#..#", "#..#"],
  T: ["####", ".##.", ".##.", ".##.", ".##."],
  P: ["###.", "#..#", "#..#", "###.", "#..."], // the loop closes inside one text row, so no line gap splits it
  L: ["#...", "#...", "#...", "#...", "####"],
  Y: ["#..#", ".##.", ".##.", ".##.", ".##."], // the arms meet in a V on the first text row
  R: ["###.", "#..#", "###.", "#.#.", "#..#"],
  O: [".##.", "#..#", "#..#", "#..#", ".##."],
  U: ["#..#", "#..#", "#..#", "#..#", ".##."],
  D: ["###.", "#..#", "#..#", "#..#", "###."],
  M: ["#...#", "##.##", "#.#.#", "#...#", "#...#"],
  I: ["###", ".#.", ".#.", ".#.", "###"],
  C: [".###", "#...", "#...", "#...", ".###"],
};

/** A word in the pixel font: three text rows. */
export function pixelWord(word: string): [string, string, string] {
  const rows: [string, string, string] = ["", "", ""];
  for (const ch of word.toUpperCase()) {
    const g = FONT[ch];
    if (!g) throw new Error(`no pixel glyph for "${ch}"`);
    const px = [...g, "...."]; // six pixel rows: three text rows
    for (const r of [0, 1, 2] as const) {
      const [top, bottom] = [px[2 * r], px[2 * r + 1]];
      rows[r] += [...top].map((t, i) => (t === "#" && bottom[i] === "#" ? "█" : t === "#" ? "▀" : bottom[i] === "#" ? "▄" : " ")).join("") + " ";
    }
  }
  // Drop only the last separator, never trailing blanks: a shorter row would shift whatever follows it (T's last row ends blank).
  return rows.map((r) => r.slice(0, -1)) as [string, string, string];
}

const WHITE = "colour255";
const YELLOW = "colour221"; // a spotlight: the one brand colour
const MUTED = "colour245";
const DIVIDER = "colour240";
const BAR = "colour235";
/**
 * The mark: a microphone across the three title rows, seven cells wide. The yellow head sits in a white cradle (the
 * cells where they meet are half of each), then the stem and the foot.
 */
const MARK: [string, string, string] = [`#[fg=${WHITE}]▄ #[fg=${YELLOW}]███#[fg=${WHITE}] ▄`, `#[fg=${WHITE}]▀▄#[fg=${YELLOW},bg=${WHITE}]▀▀▀#[fg=${WHITE},bg=${BAR}]▄▀`, `#[fg=${WHITE}] ▄▄█▄▄ `];

/** The header's three rows (tmux status-format): mark and title on the left; where Claude Code runs, and the playground, on the right. */
export function headerRows(): [string, string, string] {
  const open = pixelWord("OPEN");
  const mic = pixelWord("MIC");
  const right = [`#[fg=${MUTED}]CLAUDE CODE ON  `, `#[fg=${YELLOW}]● #[fg=colour255,bold]#{@openmic_where}#[nobold]  `, `#[fg=${MUTED}]#{@openmic_title}  `];
  return [0, 1, 2].map((r) => `#[align=left] ${MARK[r]}  #[fg=${WHITE}]${open[r]}   #[fg=${YELLOW}]${mic[r]}#[align=right]${right[r]}`) as [string, string, string];
}

/** Each pane's title: Claude Code (and where it runs), Run view (the panel), Commands (a shell for openmic). */
// No commas inside the branches: tmux reads a comma there as the end of the branch (so #[fg=x]#[bold], not #[fg=x,bold]).
// The right side holds two tabs, Run view and Commands: the one showing is in the window, the other waits in a hidden
// window (swap-pane). The title shows both, the active one bright; a click on it switches.
// Browser-style tabs: the open one a raised, lighter block with a bright label; the other darker and muted. An icon each.
// Run view has sound levels (a microphone picking something up); Commands a prompt. Both white and yellow.
const ICON: Record<string, string> = { "Run view": `#[fg=${WHITE}]▂▅#[fg=${YELLOW}]▇▃`, Commands: `#[fg=${WHITE}]❯❯#[fg=${YELLOW}]▁▁` };
const tab = (name: string, on: boolean) =>
  on ? `#[bg=colour239]  ${ICON[name]}#[bg=colour239] #[fg=colour255]#[bold]${name}  #[nobold]#[bg=default]` : `#[bg=colour236]  ${ICON[name]}#[bg=colour236] #[fg=${MUTED}]${name}  #[bg=default]`;
export const PANE_TITLES =
  `#{?#{==:#{pane_index},0},#[fg=colour240]─#[bg=colour239]  #[fg=colour173]▐▛▜▌#[bg=colour239] #[fg=colour255]#[bold]Claude Code#[nobold] #[fg=colour250]· #{@openmic_where}  #[bg=default],` +
  `#[fg=colour240]─#{?#{m:*panel*,#{pane_start_command}},${tab("Run view", true)} ${tab("Commands", false)},${tab("Run view", false)} ${tab("Commands", true)}}` +
  ` #[fg=colour240]click a tab to switch }`;

/** Swap the right side between Run view and Commands (the other one waits, still running, in the hidden window 1). */
export const toggleTabArgs = (session: string) => ["swap-pane", "-d", "-s", `${session}:1.0`, "-t", `${session}:0.1`];

/** The window's tmux options. */
export const WINDOW_STYLE: Array<[string, string]> = [
  ["status", "3"],
  ["status-position", "top"],
  ["status-style", `bg=${BAR},fg=colour252`],
  ["status-format[0]", headerRows()[0]],
  ["status-format[1]", headerRows()[1]],
  ["status-format[2]", headerRows()[2]],
  ["pane-border-status", "top"],
  ["pane-border-lines", "single"],
  ["pane-border-style", `fg=${DIVIDER}`],
  ["pane-active-border-style", `fg=${DIVIDER}`], // one colour everywhere: tmux would otherwise colour only the active side
  ["pane-border-format", PANE_TITLES],
  ["mouse", "on"],
];

/** The commands area: a shell in the repo, opening with what can be typed there. */
export const commandsShell = () =>
  `printf '\\n  \\033[38;5;245mapl status · openmic list · openmic link · openmic logoff · openmic shutdown\\n  back to the Run view: openmic view or click the title\\033[0m\\n\\n'; exec "\${SHELL:-/bin/zsh}" -l`;

/**
 * Claude Code's sign-in link is 79 characters. In a narrower pane it breaks over two lines, and a terminal that opens
 * it from the text leaves the end off: claude.ai then says the link is not valid.
 */
export const CLAUDE_MIN_COLUMNS = 82;
const PANEL_MIN_COLUMNS = 40;

/** The panel's columns in a window this wide: half, less whatever Claude Code needs to keep its sign-in link whole. */
export function panelColumns(windowColumns: number): number {
  const half = Math.floor((windowColumns - 1) / 2); // one column is the border between the two
  const spare = windowColumns - 1 - CLAUDE_MIN_COLUMNS;
  return spare >= PANEL_MIN_COLUMNS ? Math.min(half, spare) : half;
}
