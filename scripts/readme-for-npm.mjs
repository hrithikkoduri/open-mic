// The README's pictures are files in this repo (docs/), which npm's page cannot reach while the repo is private. So
// the package carries them, and the README that goes into the package points at them on unpkg. prepack rewrites the
// README; postpack (--restore) puts the repo's own back.
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const readme = new URL("../README.md", import.meta.url);
const kept = new URL("../.README.repo.md", import.meta.url);
const { name, version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

if (process.argv.includes("--restore")) {
  if (existsSync(kept)) {
    copyFileSync(kept, readme);
    rmSync(kept);
  }
} else {
  if (!existsSync(kept)) copyFileSync(readme, kept); // a pack that died half way left the rewritten one: keep the first copy
  writeFileSync(readme, readFileSync(kept, "utf8").replaceAll('src="docs/', `src="https://unpkg.com/${name}@${version}/docs/`));
}
