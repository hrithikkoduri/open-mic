// The page every page sits in: head, the top bar, the footer.
import { wordmark } from "./brand.mjs";

export const SITE = "https://open-mic.dev";
export const NPM = "https://www.npmjs.com/package/open-mic";
export const GITHUB = "https://github.com/hrithikkoduri/open-mic";
export const RUNTA = "https://runta.com";
export const RUNTA_GITHUB = "https://github.com/runta-dev";
export const TAGLINE = "A tough world to please, built for your AI agent to get better in.";
export const SUBHEAD = "Simulated users, tasks and services where your agent can bomb its way to reliability.";

// GitHub's mark, from Simple Icons (CC0). Kept here, not in logos.mjs, so this file imports nothing that imports it.
const GITHUB_MARK = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></svg>`;

const FOOT = (root) => `<footer class="foot">
  <div class="wrap foot-in">
    <div class="foot-brand">
      ${wordmark(2)}
      <p>${TAGLINE}</p>
    </div>
    <nav aria-label="Footer">
      <a href="${root}docs/">Docs</a>
      <a href="${root}docs/quick-start/">Quick start</a>
      <a href="${root}demo/">Demo run</a>
      <a href="${NPM}">npm</a>
      <a href="${GITHUB}">GitHub</a>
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
      ${link(`${root}how-it-works/`, "How it works", "how")}
      ${link(`${root}docs/`, "Docs", "docs")}
      ${link(`${root}demo/`, "Demo", "demo")}
      <a href="${NPM}">npm<span class="out" aria-hidden="true">↗</span></a>
      <a class="gh" href="${GITHUB}" aria-label="Open Mic on GitHub">${GITHUB_MARK}<span>GitHub</span></a>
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
