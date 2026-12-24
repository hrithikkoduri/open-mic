# Open Mic desktop app

A Mac app (Tauri 2) for testing and fixing an AI agent with Open Mic: a repo's sessions, the conversation with Claude
Code or Codex, the run, the plan, the changes and the documents. It keeps no logic of its own: it asks the `open-mic`
command, which it carries along with Node.

```bash
npm ci && (cd ../.. && npm ci)     # the app shares code with packages/, so both are needed
npm run app                        # builds the app and its disk image
npm run release                    # the same, signed and checked by Apple: what people download
npx tauri dev                      # development, with the `open-mic` on your PATH (or OPEN_MIC_CLI="node …/open-mic.mjs")
```

Start it in a repo: `open -a "Open Mic" --args /path/to/repo`, or set `OPEN_MIC_REPO`.
