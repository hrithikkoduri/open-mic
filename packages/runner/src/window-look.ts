// How the apl window looks (SPEC §5.10): a two-row header with the two-tone rhombus mark and AGENT PLAYGROUND in a
// small pixel font (AGENT violet, PLAYGROUND amber), where Claude Code runs on the right of it, one divider colour,
// and titled panes: Claude Code, Run view, Commands. Pure, so it can be tested.

/** A 4×4 pixel font, drawn two pixel rows per text row with half blocks. Only the letters the title needs. */
const FONT: Record<string, string[]> = {
  A: [".##.", "#..#", "####", "#..#"],
  G: [".###", "#...", "#.##", ".###"],
  E: ["####", "###.", "#...", "####"],
  N: ["#..#", "##.#", "#.##", "#..#"],
  T: ["####", ".##.", ".##.", ".##."],
  P: ["###.", "#..#", "###.", "#..."],
  L: ["#...", "#...", "#...", "####"],
  Y: ["#..#", ".##.", ".##.", ".##."],
  R: ["###.", "#..#", "###.", "#..#"],
  O: [".##.", "#..#", "#..#", ".##."],
  U: ["#..#", "#..#", "#..#", ".##."],
  D: ["###.", "#..#", "#..#", "###."],
};

/** A word in the pixel font: two text rows. */
export function pixelWord(word: string): [string, string] {
  const rows: [string, string] = ["", ""];
  for (const ch of word.toUpperCase()) {
    const g = FONT[ch];
    if (!g) throw new Error(`no pixel glyph for "${ch}"`);
    for (const r of [0, 1] as const) {
      const [top, bottom] = [g[2 * r], g[2 * r + 1]];
      rows[r] += [...top].map((t, i) => (t === "#" && bottom[i] === "#" ? "█" : t === "#" ? "▀" : bottom[i] === "#" ? "▄" : " ")).join("") + " ";
    }
  }
  return [rows[0].trimEnd(), rows[1].trimEnd()];
}

const VIOLET = "colour141";
const AMBER = "colour215";
const MUTED = "colour245";
const DIVIDER = "colour97";
/** The mark: an outline rhombus, violet on the left, amber on the right. */
const MARK: [string, string] = [`#[fg=${VIOLET}]▗▞#[fg=${AMBER}]▚▖`, `#[fg=${VIOLET}]▝▚#[fg=${AMBER}]▞▘`];

/** The header's two rows (tmux status-format): mark and title on the left, where Claude Code runs on the right. */
export function headerRows(): [string, string] {
  const agent = pixelWord("AGENT");
  const playground = pixelWord("PLAYGROUND");
  return [0, 1].map((r) =>
    [
      `#[align=left] ${MARK[r]} #[fg=${VIOLET}]${agent[r]}   #[fg=${AMBER}]${playground[r]}`,
      r === 0 ? `#[align=centre]#[fg=${MUTED}]#{@apl_title}` : "",
      r === 0 ? `#[align=right]#[fg=${MUTED}]CLAUDE CODE ON  ` : `#[align=right]#[fg=${AMBER}]● #[fg=colour255,bold]#{@apl_where}#[nobold]  `,
    ].join(""),
  ) as [string, string];
}

/** Each pane's title: Claude Code (and where it runs), Run view (the panel), Commands (a shell for apl). */
// No commas inside the branches: tmux reads a comma there as the end of the branch (so #[fg=x]#[bold], not #[fg=x,bold]).
export const PANE_TITLES =
  `#{?#{==:#{pane_index},0}, #[fg=colour255]#[bold]Claude Code#[nobold] #[fg=${MUTED}]· #{@apl_where} ,` +
  `#{?#{==:#{pane_index},1}, #[fg=${VIOLET}]▗▞#[fg=${AMBER}]▚▖ #[fg=colour255]#[bold]Run view#[nobold] , #[fg=colour255]#[bold]Commands#[nobold] #[fg=${MUTED}]· apl help lists them }}`;

/** The window's tmux options. */
export const WINDOW_STYLE: Array<[string, string]> = [
  ["status", "2"],
  ["status-position", "top"],
  ["status-style", "bg=colour235,fg=colour252"],
  ["status-format[0]", headerRows()[0]],
  ["status-format[1]", headerRows()[1]],
  ["pane-border-status", "top"],
  ["pane-border-lines", "single"],
  ["pane-border-style", `fg=${DIVIDER}`],
  ["pane-active-border-style", `fg=${DIVIDER}`], // one colour everywhere: tmux would otherwise colour only the active side
  ["pane-border-format", PANE_TITLES],
  ["mouse", "on"],
];

/** The commands area: a shell in the repo, opening with what can be typed there. */
export const COMMANDS_LINES = 8;
export const commandsShell = () => `printf '\\n  \\033[38;5;245mapl status · apl list · apl link  (they only show)\\033[0m\\n\\n'; exec "\${SHELL:-/bin/zsh}" -l`;
