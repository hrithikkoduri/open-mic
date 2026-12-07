// A queue of lines from a process's stdout that can be read with a timeout without losing lines:
// a read that times out leaves the next line for the next read.
export type NextLine = { kind: "line"; line: string } | { kind: "end" } | { kind: "timeout" };

export interface LineSource {
  next(timeoutMs: number): Promise<NextLine>;
}

export class LineQueue implements LineSource {
  private lines: string[] = [];
  private ended = false;
  private partial = "";
  private wake: (() => void) | undefined;

  /** Feed raw output; complete lines are queued, the rest waits for more. */
  write(chunk: string) {
    const parts = (this.partial + chunk).split("\n");
    this.partial = parts.pop() ?? "";
    for (const part of parts) this.push(part.replace(/\r$/, ""));
  }

  push(line: string) {
    this.lines.push(line);
    this.wake?.();
  }

  end() {
    if (this.partial) this.push(this.partial);
    this.partial = "";
    this.ended = true;
    this.wake?.();
  }

  async next(timeoutMs: number): Promise<NextLine> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const line = this.lines.shift();
      if (line !== undefined) return { kind: "line", line };
      if (this.ended) return { kind: "end" };
      const left = deadline - Date.now();
      if (left <= 0) return { kind: "timeout" };
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, left);
        this.wake = () => {
          clearTimeout(timer);
          resolve();
        };
      });
      this.wake = undefined;
    }
  }
}
