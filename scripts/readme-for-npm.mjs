// The README's pictures are files in this repo (docs/), which npm's page cannot reach while the repo is private. So
// the package carries them, and the README that goes to npm points at them on unpkg.
//
// npm reads the README twice when publishing: once into the package file, and once more from disk, after packing, for
// the text its website shows. So on a publish the rewritten README has to stay on disk until the very end:
//   prepublishOnly, prepack   rewrite it (the repo's own is kept in .README.repo.md)
//   postpack                  put the repo's own back, but not during a publish
//   postpublish               put the repo's own back
// A publish that stops half way leaves the rewritten one: `node scripts/readme-for-npm.mjs --restore` puts it back.
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const readme = new URL("../README.md", import.meta.url);
const kept = new URL("../.README.repo.md", import.meta.url);
const { name, version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const publishing = process.env.npm_command === "publish";

function restore() {
  if (!existsSync(kept)) return;
  copyFileSync(kept, readme);
  rmSync(kept);
}

if (process.argv.includes("--restore")) restore();
else if (process.argv.includes("--restore-after-pack")) {
  if (!publishing) restore();
} else {
  if (!existsSync(kept)) copyFileSync(readme, kept); // already rewritten: keep the first copy
  writeFileSync(readme, readFileSync(kept, "utf8").replaceAll('src="docs/', `src="https://unpkg.com/${name}@${version}/docs/`));
}
