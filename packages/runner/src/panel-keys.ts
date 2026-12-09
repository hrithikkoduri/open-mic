// The open-mic panel's input, one key at a time: a terminal can send several keys in one read (fast presses, key repeat,
// tmux), and each must act on its own. Mouse reports (SGR) and escape sequences stay whole.
const KEY = /\x1b\[<\d+;\d+;\d+[Mm]|\x1b\[[0-9;]*[A-Za-z~]|\x1bO.|[\s\S]/g;

export const splitKeys = (data: string): string[] => data.match(KEY) ?? [];

/** A mouse report: the button, the column and the row; a release (lowercase m) is undefined. */
export function mouseOf(key: string): { button: number; x: number; y: number } | undefined {
  const m = /^\x1b\[<(\d+);(\d+);(\d+)M$/.exec(key);
  return m ? { button: Number(m[1]), x: Number(m[2]), y: Number(m[3]) } : undefined;
}
