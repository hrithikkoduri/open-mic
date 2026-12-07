#!/usr/bin/env -S npx tsx
// apl: the user's terminal entry point (SPEC §5.4, §7). Commands land milestone by milestone.
const commands: Record<string, string> = {
  "key set <provider>": "store a provider key as a Runta secret, read with hidden input (M3)",
  runner: "run rounds on the primary computer (M6)",
  "progress-page": "serve the progress page behind a secret-token link (M8)",
};

const usage = ["usage: apl <command>", "", ...Object.entries(commands).map(([c, d]) => `  ${c.padEnd(20)} ${d}`)].join("\n");
const [command] = process.argv.slice(2);
if (command) {
  console.error(`apl ${command}: not built yet\n\n${usage}`);
  process.exitCode = 1;
} else {
  console.log(usage);
}
