// Where the laptop keeps the user's Runta token (SPEC §7). Written by `open-mic login` from hidden terminal
// input, never through chat. RUNTA_TOKEN in the environment wins, for scripts and CI.
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const configDir = () => process.env.OPEN_MIC_CONFIG_DIR ?? join(homedir(), ".config", "open-mic");
export const credentialsPath = () => join(configDir(), "credentials.json");

export function saveRuntaToken(token: string) {
  mkdirSync(configDir(), { recursive: true, mode: 0o700 });
  writeFileSync(credentialsPath(), JSON.stringify({ runta_token: token }) + "\n", { mode: 0o600 });
  chmodSync(credentialsPath(), 0o600);
}

export function loadRuntaToken(): string {
  if (process.env.RUNTA_TOKEN) return process.env.RUNTA_TOKEN;
  if (existsSync(credentialsPath())) {
    const { runta_token } = JSON.parse(readFileSync(credentialsPath(), "utf8")) as { runta_token?: string };
    if (runta_token) return runta_token;
  }
  throw new Error("not signed in to Runta: run `open-mic login` in your terminal; it walks you through making a free account and an API key");
}
