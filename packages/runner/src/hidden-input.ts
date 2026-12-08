// Read a secret from the terminal without echoing it. When stdin isn't a terminal (a pipe), read one line.
import { createInterface } from "node:readline";

/** Terminals wrap pasted text in "bracketed paste" markers (ESC[200~ … ESC[201~); keep only the text. */
export const cleanPasted = (value: string) =>
  value
    .replace(/\x1b\[20[01]~/g, "")
    .replace(/[\x00-\x1f\x7f]/g, "")
    .trim();

export function readHidden(prompt: string): Promise<string> {
  const input = process.stdin;
  if (!input.isTTY) {
    return new Promise((resolve) => {
      const rl = createInterface({ input });
      rl.once("line", (line) => {
        rl.close();
        resolve(cleanPasted(line));
      });
    });
  }
  process.stdout.write(prompt);
  input.setRawMode(true);
  input.resume();
  input.setEncoding("utf8");
  return new Promise((resolve, reject) => {
    let value = "";
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          done();
          return resolve(cleanPasted(value));
        }
        if (ch === "\u0003") {
          done();
          return reject(new Error("cancelled"));
        }
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
        else value += ch;
      }
    };
    const done = () => {
      input.off("data", onData);
      input.setRawMode(false);
      input.pause();
      process.stdout.write("\n");
    };
    input.on("data", onData);
  });
}
