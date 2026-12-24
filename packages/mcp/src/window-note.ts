// Whether Claude Code runs in the open-mic window (SPEC §5.10): `open-mic` starts it with OPEN_MIC_WINDOW=1, and the MCP server, its
// child, sees the same. In the window the panel on the right runs open-mic commands, so Claude Code points there instead of
// to "your own terminal".
export const inWindow = (env = process.env) => env.OPEN_MIC_WINDOW === "1";

/** The desktop app: the audit and its findings are on screen beside the conversation, with buttons to test them. */
export const inApp = (env = process.env) => env.OPEN_MIC_APP === "1";

/** How to ask the user to run an open-mic command, in the window or out of it. */
export const askToRun = (command: string, env = process.env) =>
  inWindow(env)
    ? `tell the user, in one line: "Your move is in the panel on the right: click it and press Enter." (it runs \`${command}\`; never send them to another terminal)`
    : `ask the user to run \`${command}\` in their own terminal`;

export const WINDOW_NOTE =
  'The user is in the open-mic window: you on the left, the Open Mic panel on the right with tabs Now (their next move), Audit, Plan (goals, tasks, simulated users) and Rounds. When they must run open-mic login or open-mic keys, say: "Your move is in the panel on the right: click it and press Enter." Never send them to another terminal. The Plan and Rounds tabs show the details, so keep your messages short.';

/** How every Open Mic message to the user reads: short, scannable, and decisions as choices to pick. */
/** Where Claude Code may look while reading the agent (SPEC §5.7): the repo only. */
export const STAY_IN_REPO =
  "Stay inside the user's repo: read its files and its own environment (its .venv, node_modules, lock files, `pip show` / `npm ls` run in the repo). Never search the whole disk or the home folder (no `find /`, no `find ~`): macOS then asks the user for access to Documents, Photos, Music and network drives, and it takes minutes. If a package's source isn't in the repo's environment, go by its documentation or ask the user.";

export const MESSAGE_STYLE =
  "How to write to the user, in every Open Mic message: one opening line saying what happened or what's next, then a table or at most five short bullets; bold only the few words that matter; no paragraphs; about a dozen lines at most. End every message with a line starting 'Next:' that says what happens next, or what is theirs to do. Call show_status at the start of every step, with what you are doing and why, so the panel and the progress page always show it. Right before you ask the user something or wait on them, call show_move with what is theirs to do, and show_move with done: true once they've done it. Keep two things apart in your words: whether a test ran, and how the agent did in it. A test the agent didn't pass is the agent's result: say \"your agent didn't pass it\" or \"your agent failed 3 of 16 tests\", never \"the test failed\", which reads as the testing being broken. When something of ours breaks (the setup, the adapter, the judge), say that the test couldn't run, and why. When the user must decide (start, change the plan, pin dependencies, run the token-saving check), ask with the AskUserQuestion tool: two to four short options, the recommended one first, never a question buried in text.";
