// A panel line cut to the pane's width (SPEC §5.10). Colour codes don't count toward it. A line that wrapped would push
// every row below it down one, and clicks would land on the wrong row.
export function clip(line: string, width: number): string {
  let out = "";
  let seen = 0;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "\x1b") {
      const code = /^\x1b\[[0-9;?]*[A-Za-z]/.exec(line.slice(i));
      if (code) {
        out += code[0];
        i += code[0].length - 1;
        continue;
      }
    }
    if (seen >= width - 1) return `${out}\x1b[0m`;
    out += line[i];
    seen++;
  }
  return out;
}
