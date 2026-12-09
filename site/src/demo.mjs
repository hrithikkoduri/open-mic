// /demo/: the watch page's replay of a real, recorded run, under the site's top bar. The replay itself is the
// product's own page, built from packages/progress-page (see the README here) and copied into public/demo/run/.
import { page } from "./layout.mjs";

export const demo = () =>
  page({
    title: "The demo run",
    description: "The demo run: a sample airline agent goes from 1 of 12 tests passing to 12 of 12 in three rounds. Scrub through it.",
    path: "/demo/",
    root: "../",
    section: "demo",
    footer: false,
    body: `<main class="demo">
  <p class="demo-note"><i class="live"></i><span><b>The demo run.</b> A sample airline agent, three rounds, 1 of 12 tests passing to 12 of 12. Press play, or drag along the timeline at the bottom.</span><a href="run/">Open it on its own</a></p>
  <iframe src="run/" title="The watch page, replaying a recorded Open Mic run" loading="eager"></iframe>
</main>`,
  });
