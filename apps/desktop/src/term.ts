// A real terminal in the window: one PTY (src-tauri/src/pty.rs) drawn by xterm.js. The studio shows it when you switch
// the conversation to Terminal: the agent's own screen, for the moments a chat view can't cover (sign-in, a prompt).
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";

/** One PTY drawn by xterm.js; closing it stops what runs in it. */
export class Term {
  private xterm = new Terminal({
    fontFamily: '"SF Mono", ui-monospace, Menlo, monospace',
    fontSize: 12.5,
    lineHeight: 1.15,
    cursorBlink: true,
    allowProposedApi: true,
    theme: { background: "#101010", foreground: "#ecebe6", cursor: "#ecebe6", selectionBackground: "#3a3a3a", black: "#1a1a1a", brightBlack: "#6c6b66" },
    scrollback: 20000,
  });
  private fit = new FitAddon();
  private id = 0;
  private stops: Array<() => void> = [];

  constructor(private el: HTMLElement) {
    this.xterm.loadAddon(this.fit);
    this.xterm.open(el);
    this.fit.fit();
  }

  async start(command: string, cwd: string) {
    this.id = await invoke<number>("pty_open", { command, cwd, cols: this.xterm.cols, rows: this.xterm.rows });
    const id = this.id;
    this.stops.push(await listen<{ id: number; data: string }>("pty://data", (e) => e.payload.id === id && this.xterm.write(e.payload.data)));
    this.stops.push(await listen<{ id: number }>("pty://exit", (e) => e.payload.id === id && this.xterm.write("\r\n\x1b[2m[it ended: close this session, or open it again]\x1b[0m\r\n")));
    const input = this.xterm.onData((data) => void invoke("pty_write", { id, data }).catch(() => undefined));
    this.stops.push(() => input.dispose());
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(this.el);
    this.stops.push(() => ro.disconnect());
    this.xterm.focus();
  }

  resize() {
    this.fit.fit();
    if (this.id) void invoke("pty_resize", { id: this.id, cols: this.xterm.cols, rows: this.xterm.rows }).catch(() => undefined);
  }

  close() {
    for (const stop of this.stops) stop();
    if (this.id) void invoke("pty_close", { id: this.id });
    this.xterm.dispose();
    this.el.replaceChildren();
  }
}
