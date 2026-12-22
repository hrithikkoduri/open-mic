// How the open-mic window looks (SPEC §5.10): a four-row header with the microphone mark, its red live light and
// OPEN MIC in a pixel font (OPEN off-white, MIC in the live light's red); where Claude Code runs on the right of it; one grey divider; and titled
// panes: Claude Code, Run view, Commands. Pure, so it can be tested.

/** A 5×7 pixel font (the dot-matrix size), drawn two pixel rows per text row. */
const FONT: Record<string, string[]> = {
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  N: ["#...#", "##..#", "##..#", "#.#.#", "#..##", "#..##", "#...#"],
  M: ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"],
  I: ["###", ".#.", ".#.", ".#.", ".#.", ".#.", "###"],
  C: [".###.", "#...#", "#....", "#....", "#....", "#...#", ".###."],
};
/**
 * The header's height in text rows: ten pixel rows. The mark and the letters are both seven pixels tall and sit in
 * the middle of it, one empty pixel row above them and two below, so nothing touches the pane titles.
 */
export const HEADER_ROWS = 5;
const TEXT_ROWS = Array.from({ length: HEADER_ROWS }, (_, r) => r);
/** Seven pixel rows of art, placed in the header's ten. */
const centred = (art: string[]) => {
  const blank = ".".repeat(art[0].length);
  return [blank, ...art, blank, blank];
};

/** A word in the pixel font: the header's text rows. */
export function pixelWord(word: string): string[] {
  const rows = TEXT_ROWS.map(() => "");
  for (const ch of word.toUpperCase()) {
    const g = FONT[ch];
    if (!g) throw new Error(`no pixel glyph for "${ch}"`);
    const px = centred(g);
    for (const r of TEXT_ROWS) {
      const [top, bottom] = [px[2 * r], px[2 * r + 1]];
      rows[r] += [...top].map((t, i) => (t === "#" && bottom[i] === "#" ? "█" : t === "#" ? "▀" : bottom[i] === "#" ? "▄" : " ")).join("") + " ";
    }
  }
  // Drop only the last separator, never trailing blanks: a shorter row would shift whatever follows it.
  return rows.map((r) => r.slice(0, -1));
}

const BRAND = "colour255"; // off-white: the mark's head and the wordmark
const STAND = "colour247"; // the mark's cradle, stem and foot
const LIVE = "colour203"; // the red light: the mic is on. The brand's only colour: here, and wherever the panel needs the user's eye
const MUTED = "colour245";
const DIVIDER = "colour240";
const BAR = "colour235";

/** The microphone, seven pixel rows like the letters: h is the head, w the cradle that holds it, the stem and the foot. */
const MIC = ["...hhh...", "..hhhhh..", "w.hhhhh.w", ".w.hhh.w.", "..wwwww..", "....w....", "..wwwww.."];

/**
 * Pixel art in two or more colours as tmux format rows. A cell is two pixels, one above the other: a half block when
 * only one is lit or both share a colour, and a top half over a coloured background when they differ.
 */
export function pixelArt(art: string[], colours: Record<string, string>): string[] {
  const px = centred(art);
  return TEXT_ROWS.map((r) => {
    let row = "";
    let fg = "";
    for (let i = 0; i < px[0].length; i++) {
      const [top, bottom] = [colours[px[2 * r][i]], colours[px[2 * r + 1][i]]];
      if (!top && !bottom) {
        row += " ";
        continue;
      }
      const colour = top ?? bottom;
      if (colour !== fg) row += `#[fg=${(fg = colour)}]`;
      row += top && bottom && top !== bottom ? `#[bg=${bottom}]▀#[bg=${BAR}]` : top && bottom ? "█" : top ? "▀" : "▄";
    }
    return row;
  });
}

/** The header's rows (tmux status-format): mark, live light and title on the left; where Claude Code runs, and the playground, on the right. */
export function headerRows(): string[] {
  const mark = pixelArt(MIC, { h: BRAND, w: STAND });
  const light = [`#[fg=${LIVE}]▄▄`, `#[fg=${LIVE}]▀▀`, "  ", "  ", "  "]; // two pixels square at the top right of the mic, like the light on a camera
  const open = pixelWord("OPEN");
  const mic = pixelWord("MIC");
  const right = [`#[fg=${MUTED}]CLAUDE CODE ON  `, `#[fg=${LIVE}]● #[fg=colour255,bold]#{@open_mic_where}#[nobold]  `, `#[fg=${MUTED}]#{@open_mic_title}  `, ""];
  right.unshift(""); // three lines in five rows: one empty row above and below
  return TEXT_ROWS.map((r) => `#[align=left] ${mark[r]} ${light[r]}  #[fg=${BRAND}]${open[r]}   #[fg=${LIVE}]${mic[r]}#[align=right]${right[r]}`);
}

/** Each pane's title: Claude Code (and where it runs), Run view (the panel), Commands (a shell for open-mic). */
// No commas inside the branches: tmux reads a comma there as the end of the branch (so #[fg=x]#[bold], not #[fg=x,bold]).
// The right side holds two tabs, Run view and Commands: the one showing is in the window, the other waits in a hidden
// window (swap-pane). The title shows both, the active one bright; a click on it switches.
// Browser-style tabs: the open one a raised, lighter block with a bright label; the other darker and muted. An icon each.
// Run view has sound levels (a microphone picking something up); Commands a prompt. Each in the two tones:
// off-white, then the live light's red.
const ICON: Record<string, string> = { "Run view": `#[fg=${BRAND}]▂▅#[fg=${LIVE}]▇▃`, Commands: `#[fg=${BRAND}]❯❯#[fg=${LIVE}]▁▁` };
const tab = (name: string, on: boolean) =>
  on ? `#[bg=colour239]  ${ICON[name]}#[bg=colour239] #[fg=colour255]#[bold]${name}  #[nobold]#[bg=default]` : `#[bg=colour236]  ${ICON[name]}#[bg=colour236] #[fg=${MUTED}]${name}  #[bg=default]`;
export const PANE_TITLES =
  `#{?#{==:#{pane_index},0},#[fg=colour240]─#[bg=colour239]  #[fg=colour173]▐▛▜▌#[bg=colour239] #[fg=colour255]#[bold]#{?#{@open_mic_agent},#{@open_mic_agent},Claude Code}#[nobold] #[fg=colour250]· #{@open_mic_where}  #[bg=default],` +
  `#[fg=colour240]─#{?#{m:*panel*,#{pane_start_command}},${tab("Run view", true)} ${tab("Commands", false)},${tab("Run view", false)} ${tab("Commands", true)}}` +
  ` #[fg=colour240]click a tab to switch }`;

/** Swap the right side between Run view and Commands (the other one waits, still running, in the hidden window 1). */
export const toggleTabArgs = (session: string) => ["swap-pane", "-d", "-s", `${session}:1.0`, "-t", `${session}:0.1`];

/** The window's tmux options. */
export const WINDOW_STYLE: Array<[string, string]> = [
  ["status", String(HEADER_ROWS)],
  ["status-position", "top"],
  ["status-style", `bg=${BAR},fg=colour252`],
  ...headerRows().map((row, r): [string, string] => [`status-format[${r}]`, row]),
  ["pane-border-status", "top"],
  ["pane-border-lines", "single"],
  ["pane-border-style", `fg=${DIVIDER}`],
  ["pane-active-border-style", `fg=${DIVIDER}`], // one colour everywhere: tmux would otherwise colour only the active side
  ["pane-border-format", PANE_TITLES],
  ["mouse", "on"],
];

/** The commands area: a shell in the repo, opening with what can be typed there. */
export const commandsShell = () =>
  `printf '\\n  \\033[38;5;245mapl status · open-mic list · open-mic link · open-mic logoff · open-mic shutdown\\n  back to the Run view: open-mic view or click the title\\033[0m\\n\\n'; exec "\${SHELL:-/bin/zsh}" -l`;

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
