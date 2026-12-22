// A real terminal in the window: one PTY (src-tauri/src/pty.rs) drawn by xterm.js. The agent itself runs here. The
// studio shows what it says as a conversation, and shows this terminal when the agent waits at something only a
// terminal can answer (trusting a folder, signing in, a permission), or when you switch to it.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";

/** What on the agent's screen means it is waiting for a key press that the conversation can't give. */
const WAITS = /enter to (confirm|continue|select)|Do you want to|Yes, I (trust|accept)|Select login method|Paste code here|Press Enter to continue/i;

/** One PTY drawn by xterm.js; closing it stops what runs in it. */
export class Term {
  private xterm = new Terminal({
    fontFamily: '"Geist Mono Variable", "SF Mono", ui-monospace, Menlo, monospace',
    fontSize: 12.5,
    lineHeight: 1.15,
    cursorBlink: true,
    allowProposedApi: true,
    theme: { background: "#0b0b0b", foreground: "#ecebe6", cursor: "#ecebe6", selectionBackground: "#3a3a3a", black: "#1a1a1a", brightBlack: "#6c6b66" },
    scrollback: 20000,
  });
  private fit = new FitAddon();
  private id = 0;
  private stops: Array<() => void> = [];
  private look?: ReturnType<typeof setTimeout>;
  /** Called when the agent starts or stops waiting at a prompt, and when what runs here ends. */
  onWaiting?: (waiting: boolean) => void;
  onEnd?: () => void;

  constructor(private el: HTMLElement) {
    this.xterm.loadAddon(this.fit);
    this.xterm.open(el);
    this.fit.fit();
  }

  async start(command: string, cwd: string) {
    this.id = await invoke<number>("pty_open", { command, cwd, cols: this.xterm.cols, rows: this.xterm.rows });
    const id = this.id;
    this.stops.push(
      await listen<{ id: number; data: string }>("pty://data", (e) => {
        if (e.payload.id !== id) return;
        this.xterm.write(e.payload.data);
        clearTimeout(this.look);
        this.look = setTimeout(() => this.onWaiting?.(WAITS.test(this.screen())), 250);
      }),
    );
    this.stops.push(
      await listen<{ id: number }>("pty://exit", (e) => {
        if (e.payload.id !== id) return;
        this.xterm.write("\r\n\x1b[2m[it ended]\x1b[0m\r\n");
        this.onEnd?.();
      }),
    );
    const input = this.xterm.onData((data) => this.press(data));
    this.stops.push(() => input.dispose());
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(this.el);
    this.stops.push(() => ro.disconnect());
  }

  /** What is on the terminal's screen now, as text. */
  private screen(): string {
    const b = this.xterm.buffer.active;
    const rows: string[] = [];
    for (let y = b.viewportY; y < b.viewportY + this.xterm.rows; y++) rows.push(b.getLine(y)?.translateToString(true) ?? "");
    return rows.join("\n");
  }

  /** Keys, as typed. */
  press(data: string) {
    if (this.id) void invoke("pty_write", { id: this.id, data }).catch(() => undefined);
  }

  /** A message to the agent: the text, then Enter a moment later, as the runner does when it wakes the agent (runner/wake.ts). */
  send(text: string) {
    // Several lines go in as one paste, so a line break doesn't send the message early.
    this.press(text.includes("\n") ? `\x1b[200~${text}\x1b[201~` : text);
    setTimeout(() => this.press("\r"), 180);
  }

  focus() {
    this.xterm.focus();
  }

  resize() {
    if (!this.el.clientWidth) return; // hidden: keep the size it had
    this.fit.fit();
    if (this.id) void invoke("pty_resize", { id: this.id, cols: this.xterm.cols, rows: this.xterm.rows }).catch(() => undefined);
  }

  close() {
    clearTimeout(this.look);
    for (const stop of this.stops) stop();
    if (this.id) void invoke("pty_close", { id: this.id });
    this.xterm.dispose();
    this.el.replaceChildren();
  }
}
