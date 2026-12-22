# Open Mic desktop app

Tauri 2 (Rust) app: pick your agent's repo, see its sessions as `open-mic` lists them, and open one: the agent
(Claude Code or Codex) runs in a real terminal on the left, with the watch page (on Runta) or the Run view (on the
laptop) beside it. It keeps no logic of its own: it asks the CLI (`open-mic sessions --json`, `open-mic open --json`).

```bash
npm install
npx tauri dev                      # uses `open-mic` on your PATH
OPEN_MIC_CLI="node $HOME/dev/open-mic-next/dist/open-mic.mjs" npx tauri dev   # this checkout's CLI
npx tauri build                    # src-tauri/target/release/bundle/macos/Open Mic.app
```

Start it in a repo: `open -a "Open Mic" --args /path/to/repo`, or set `OPEN_MIC_REPO`.
