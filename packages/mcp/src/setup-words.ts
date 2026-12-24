// The agent computer's setup steps (runta agent-computer.ts) as the user reads them while they run.
const WORDS: Record<string, string> = {
  "find or create the agent computer": "Connecting to its computer",
  "open the network for setup": "Opening the network for the install",
  "install Node": "Installing Node",
  "upload the harness": "Copying the test tools",
  "upload the agent's repo": "Copying your agent's code",
  "install Docker for the agent's sandbox": "Installing Docker for its sandbox",
  "start the token-counting proxy": "Starting the cost counter",
  "start the harness and fake service": "Starting the simulated services",
  "lock the network": "Locking its network",
  "save a checkpoint to reset from before each conversation": "Saving a clean copy to start each test from",
};

/** A step nobody has put into words (one of the repo's own commands) shows as it is, on one line. */
export function setupWords(step: string): string {
  const [, kind, what] = /^(setup|start): ([\s\S]+)$/.exec(step) ?? [];
  if (!what) return WORDS[step] ?? step;
  const line = what.replace(/\s+/g, " ").trim();
  return `${kind === "setup" ? "Running" : "Starting"} ${line.length > 70 ? `${line.slice(0, 69)}…` : line}`;
}
