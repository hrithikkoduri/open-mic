// /demo/: the watch page's replay of a real, recorded test, under the site's top bar. The replay itself is the
// product's own page, built from packages/progress-page (see the README here) and copied into public/demo/run/.
import { page } from "./layout.mjs";

export const demo = () =>
  page({
    title: "A whole test",
    description: "A sample airline agent goes from 1 of 12 tests passing to 12 of 12. Play it, or drag through it.",
    path: "/demo/",
    foot: false,
    body: `<main class="demo">
  <p><b>A real test of a sample airline agent.</b> It starts at 1 of 12 passing and ends at 12 of 12.</p>
  <iframe src="/demo/run/" title="A recorded Open Mic test, played back"></iframe>
</main>`,
  });
