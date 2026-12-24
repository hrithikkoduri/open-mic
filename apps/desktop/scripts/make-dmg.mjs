// The download: a disk image holding the app and a shortcut to Applications, to drag one onto the other.
// Made with hdiutil alone. Tauri's own dmg step arranges the window through Finder, which fails when no one is at the
// screen (2026-12-22: "Finder got an error: AppleEvent timed out").
// With APPLE_SIGNING_IDENTITY the image is signed; with OPEN_MIC_NOTARY_PROFILE too (made once with `xcrun notarytool
// store-credentials`), Apple checks the app and the image, and both carry its answer, so macOS opens them without a warning.
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const desktop = join(dirname(fileURLToPath(import.meta.url)), "..");
const bundle = join(process.env.CARGO_TARGET_DIR ?? join(desktop, "src-tauri", "target"), "release", "bundle");
const app = join(bundle, "macos", "Open Mic.app");
const arch = process.arch === "arm64" ? "apple-silicon" : "intel";
// No version in the name: the site links to releases/latest/download/<this file>, which must not change.
const out = join(bundle, `Open-Mic-${arch}.dmg`);
const { APPLE_SIGNING_IDENTITY: identity, OPEN_MIC_NOTARY_PROFILE: profile } = process.env;
if (profile && !identity) throw new Error("Apple only checks a signed app: set APPLE_SIGNING_IDENTITY too");
const run = (command, ...args) => execFileSync(command, args, { stdio: "inherit" });

/** Sends `file` to Apple and waits. A refusal prints Apple's reasons and stops the release. */
function notarize(file) {
  const answer = JSON.parse(execFileSync("xcrun", ["notarytool", "submit", file, "--keychain-profile", profile, "--wait", "--output-format", "json"], { encoding: "utf8" }));
  console.log(`Apple's check of ${basename(file)}: ${answer.status}`);
  if (answer.status === "Accepted") return;
  run("xcrun", "notarytool", "log", answer.id, "--keychain-profile", profile);
  process.exit(1);
}

const stage = mkdtempSync(join(tmpdir(), "open-mic-dmg-"));
if (profile) {
  const zip = join(stage, "Open Mic.zip");
  run("ditto", "-c", "-k", "--keepParent", app, zip);
  notarize(zip);
  rmSync(zip);
  run("xcrun", "stapler", "staple", app);
}
cpSync(app, join(stage, "Open Mic.app"), { recursive: true, verbatimSymlinks: true });
symlinkSync("/Applications", join(stage, "Applications"));
rmSync(out, { force: true });
run("hdiutil", "create", "-volname", "Open Mic", "-srcfolder", stage, "-ov", "-format", "UDZO", out);
rmSync(stage, { recursive: true, force: true });
if (identity) run("codesign", "--force", "--timestamp", "--sign", identity, out);
if (profile) {
  notarize(out);
  run("xcrun", "stapler", "staple", out);
}
console.log(`disk image: ${out}`);
