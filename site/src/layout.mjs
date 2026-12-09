// The page every page sits in: head, the top bar, the footer.
import { wordmark } from "./brand.mjs";

export const SITE = "https://open-mic.dev";
export const NPM = "https://www.npmjs.com/package/open-mic";
export const RUNTA = "https://runta.com";
export const RUNTA_GITHUB = "https://github.com/runta-dev";
export const TAGLINE = "A tough world to please, built for your AI agent to get better in.";
export const SUBHEAD = "Simulated users, tasks and services where your agent can bomb its way to reliability.";

const FOOT = (root) => `<footer class="foot">
  <div class="wrap foot-in">
    <div class="foot-brand">
      ${wordmark(2)}
      <p>${TAGLINE}</p>
    </div>
    <nav aria-label="Footer">
      <a href="${root}docs/">Docs</a>
      <a href="${root}docs/quick-start/">Quick start</a>
      <a href="${root}demo/">Recorded run</a>
      <a href="${NPM}">npm</a>
    </nav>
    <p class="built">Built on <a href="${RUNTA}">Runta</a> · <a href="${RUNTA_GITHUB}">@runta-dev</a></p>
  </div>
</footer>`;

const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/**
 * A whole HTML page. `root` is the way back to the site's top from this page ("" on the home page, "../" one folder
 * down), so the same files work on Vercel, on any static host and opened from disk.
 */
export function page({ title, description = SUBHEAD, path = "/", root = "", body, section = "", footer = true }) {
  const full = title ? `${title} · Open Mic` : `Open Mic: ${TAGLINE}`;
  const link = (href, label, key) => `<a href="${href}"${section === key ? ' aria-current="page"' : ""}>${label}</a>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="color-scheme" content="dark" />
<title>${esc(full)}</title>
<meta name="description" content="${esc(description)}" />
<link rel="canonical" href="${SITE}${path}" />
<meta property="og:type" content="website" />
<meta property="og:title" content="${esc(full)}" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:url" content="${SITE}${path}" />
<meta property="og:image" content="${SITE}/img/og.png" />
<meta name="twitter:card" content="summary_large_image" />
<link rel="icon" href="${root}favicon.svg" type="image/svg+xml" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono:wght@400;500&display=swap" rel="stylesheet" />
<link rel="stylesheet" href="${root}site.css" />
</head>
<body>
<header class="top">
  <div class="wrap top-in">
    <a class="home" href="${root || "./"}" aria-label="Open Mic, home">${wordmark(3)}</a>
    <nav aria-label="Site">
      ${link(`${root}docs/`, "Docs", "docs")}
      ${link(`${root}demo/`, "Demo", "demo")}
      <a href="${NPM}">npm<span class="out" aria-hidden="true">↗</span></a>
    </nav>
  </div>
</header>
${body}
${footer ? FOOT(root) : ""}
<script src="${root}site.js" defer></script>
</body>
</html>
`;
}
