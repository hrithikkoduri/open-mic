# Commands

Everything starts with `open-mic`.

| Command | What it does |
| --- | --- |
| `open-mic` | In your agent's repo: opens the Open Mic window, or comes back to a run that is going. |
| `open-mic setup` | Adds Open Mic to Claude Code as a plugin, and checks it works. Run it again after an upgrade. |
| `open-mic login` | Signs in to Runta. Walks you through making an account and an API key; hidden input. |
| `open-mic keys [name]` | In your agent's repo: stores the LLM keys your agent needs, each checked first; hidden input. A name replaces that one key. |
| `open-mic status` | Whether Claude Code has Open Mic, whether you are signed in, and which keys are stored. Never shows values. |
| `open-mic list` | Your playgrounds: status, rounds, pass rates, budget. Type to search; Enter connects. |
| `open-mic connect [playground]` | Opens Claude Code on a playground's computer. Picks for you if there is only one. |
| `open-mic link [playground]` | Prints the watch page's link. It holds the secret token. |
| `open-mic logoff` | Closes the window. The run keeps going on Runta, and `open-mic` here comes back to it. |
| `open-mic shutdown` | Ends everything for this repo: its computers on Runta, the stored keys and sign-in, the window. |

## Inside the window

The right side of the window has two tabs: the **Run view** and **Commands**, a shell in your repo. Click a tab to switch, or type `open-mic view` in Commands to go back to the Run view.

In the Commands tab these work: `open-mic status`, `list`, `link`, `view`, `logoff` and `shutdown`.

## Logging off, coming back, shutting down

- **`open-mic logoff`** only works once Claude Code has moved to the playground computer. Before that, Claude Code is still on your laptop, and closing the window would stop it.
- **`open-mic`** in the same repo finds the playground computer and opens Claude Code there as you left it.
- **`open-mic shutdown`** lists what it will remove and waits for you to type `shutdown`. It warns about commits that exist only on the playground computer. Neither computer stops by itself: they run until you shut them down.

## What to say to Claude Code

Claude Code walks you through, but two phrases start things from anywhere:

- **"audit my agent with open mic"**: the audit alone. No account needed.
- **"test my agent with open mic: it must never …"**: the full run, starting from the plan.
