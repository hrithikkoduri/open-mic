// Whether Claude Code runs in the apl window (SPEC §5.10): `apl` starts it with APL_WINDOW=1, and the MCP server, its
// child, sees the same. In the window the panel on the right runs apl commands, so Claude Code points there instead of
// to "your own terminal".
export const inWindow = (env = process.env) => env.APL_WINDOW === "1";

/** How to ask the user to run an apl command, in the window or out of it. */
export const askToRun = (command: string, env = process.env) =>
  inWindow(env)
    ? `tell the user, in one line: "Your move is in the panel on the right: click it and press Enter." (it runs \`${command}\`; never send them to another terminal)`
    : `ask the user to run \`${command}\` in their own terminal`;

export const WINDOW_NOTE =
  'The user is in the apl window: you on the left, the Agent Playground panel on the right with tabs Now (their next move), Audit, Plan (goals, tasks, simulated users) and Rounds. When they must run apl login or apl keys, say: "Your move is in the panel on the right: click it and press Enter." Never send them to another terminal. The Plan and Rounds tabs show the details, so keep your messages short.';

/** How every Agent Playground message to the user reads: short, scannable, and decisions as choices to pick. */
export const MESSAGE_STYLE =
  "How to write to the user, in every Agent Playground message: one opening line saying what happened or what's next, then a table or at most five short bullets; bold only the few words that matter; no paragraphs; about a dozen lines at most. When the user must decide (start the first run, start the rounds, change the plan, pin dependencies, run the token-saving check), ask with the AskUserQuestion tool: two to four short options, the recommended one first, never a question buried in text.";
