// The download: a disk image holding the app and a shortcut to Applications, to drag one onto the other.
// Made with hdiutil alone. Tauri's own dmg step arranges the window through Finder, which fails when no one is at the
// screen (2026-12-22: "Finder got an error: AppleEvent timed out").
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const desktop = join(dirname(fileURLToPath(import.meta.url)), "..");
const bundle = join(desktop, "src-tauri", "target", "release", "bundle");
const { version } = JSON.parse(readFileSync(join(desktop, "src-tauri", "tauri.conf.json"), "utf8"));
const arch = process.arch === "arm64" ? "apple-silicon" : "intel";
const out = join(bundle, `Open-Mic-${version}-${arch}.dmg`);
const stage = mkdtempSync(join(tmpdir(), "open-mic-dmg-"));
cpSync(join(bundle, "macos", "Open Mic.app"), join(stage, "Open Mic.app"), { recursive: true, verbatimSymlinks: true });
symlinkSync("/Applications", join(stage, "Applications"));
rmSync(out, { force: true });
execFileSync("hdiutil", ["create", "-volname", "Open Mic", "-srcfolder", stage, "-ov", "-format", "UDZO", out], { stdio: "inherit" });
rmSync(stage, { recursive: true, force: true });
console.log(`disk image: ${out}`);
