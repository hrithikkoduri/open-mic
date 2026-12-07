// One conversation with the agent: its adapter process, started per conversation (SPEC §5.2).
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { LineQueue } from "./lines.ts";
import { readTurn, type AgentTurn } from "./turn.ts";

export interface ConversationOptions {
  /** Shell command from agent-playground.yaml `adapter`. */
  command: string;
  cwd: string;
  env: Record<string, string>;
}

export interface Stopped {
  exit_code: number | null;
  stderr_tail: string;
}

const STDERR_TAIL = 4000;

export class Conversation {
  private readonly lines = new LineQueue();
  private stderr = "";
  private readonly exited: Promise<number | null>;

  private constructor(private readonly child: ChildProcessWithoutNullStreams) {
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => this.lines.write(chunk));
    child.stdout.on("end", () => this.lines.end());
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      this.stderr = (this.stderr + chunk).slice(-STDERR_TAIL);
    });
    // A write to an adapter that already exited fails with EPIPE; the next read reports "exited".
    child.stdin.on("error", () => {});
    this.exited = new Promise((resolve) => child.on("close", (code) => resolve(code)));
  }

  static start({ command, cwd, env }: ConversationOptions): Conversation {
    // Own process group, so stop() also ends anything the adapter started.
    return new Conversation(spawn("sh", ["-c", command], { cwd, env, detached: true, stdio: "pipe" }));
  }

  /** Send one user message and read the agent's turn. A timed-out turn leaves the adapter running. */
  async send(text: string, timeoutMs: number): Promise<AgentTurn> {
    if (this.child.exitCode === null && this.child.stdin.writable) this.child.stdin.write(JSON.stringify({ type: "user", text }) + "\n");
    return readTurn(this.lines, timeoutMs);
  }

  get stderrTail() {
    return this.stderr;
  }

  async stop(graceMs = 2000): Promise<Stopped> {
    if (this.child.exitCode === null && this.child.signalCode === null) {
      this.child.stdin.end();
      const killGroup = (signal: NodeJS.Signals) => {
        try {
          process.kill(-this.child.pid!, signal);
        } catch {
          // already gone
        }
      };
      killGroup("SIGTERM");
      const timer = setTimeout(() => killGroup("SIGKILL"), graceMs);
      await this.exited;
      clearTimeout(timer);
    }
    return { exit_code: await this.exited, stderr_tail: this.stderr };
  }
}
