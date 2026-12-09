# Open Mic docs

Open Mic is a simulated world for your AI agent. The people it talks to, the tasks they bring and the outside services it calls are all simulated, so your agent can fail in private, get fixed, and go again until it holds up.

It works through your own Claude Code. Open Mic adds a plugin and a window; Claude Code does the reading, the planning and the fixing. The tests run on [Runta](https://runta.com), on a locked-down computer that never holds your agent's key.

```bash
npm install -g open-mic
open-mic setup
open-mic            # in your agent's repo
```

New here? Read the [quick start](docs:quick-start), or [watch the demo run](site:demo) first.

<!-- pages -->
