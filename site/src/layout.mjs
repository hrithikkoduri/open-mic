// The page every page sits in: head, the top bar, the foot. Every address starts at the site's top ("/…").
export const SITE = "https://open-mic.dev";
export const GITHUB = "https://github.com/hrithikkoduri/open-mic";
export const RUNTA = "https://runta.com";
export const DOWNLOAD = `${GITHUB}/releases/latest/download/Open-Mic-apple-silicon.dmg`;
export const TAGLINE = "Find what breaks your AI agent";
export const ABOUT = "Open Mic tests your AI agent in a simulated world, with users, tasks and services that go wrong on purpose. It fixes what fails and gives you a pull request. Start with a free check of its GitHub repo.";

const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

const LINKS = [
  ["/#how", "How it works"],
  ["/docs/", "Docs"],
  [GITHUB, "GitHub"],
];

/** A whole HTML page. `scripts` go last in the body. */
export function page({ title, description = ABOUT, path = "/", body, foot = true, scripts = "" }) {
  const full = title ? `${title} · Open Mic` : `Open Mic: ${TAGLINE.charAt(0).toLowerCase()}${TAGLINE.slice(1)}`;
  const links = LINKS.map(([href, label]) => `<a href="${href}"${path.startsWith(href) ? ' aria-current="page"' : ""}>${label}</a>`).join("");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="color-scheme" content="dark" />
<title>${esc(full)}</title>
<meta name="description" content="${esc(description)}" />
<meta property="og:type" content="website" />
<meta property="og:title" content="${esc(full)}" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:url" content="${SITE}${path}" />
<meta property="og:image" content="${SITE}/img/og.png" />
<meta name="twitter:card" content="summary_large_image" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono:wght@400;500&display=swap" rel="stylesheet" />
<link rel="stylesheet" href="/site.css" />
</head>
<body>
<header class="top"><a href="/" aria-label="Open Mic, home"><img src="/img/wordmark.svg" height="21" alt="Open Mic" /></a><nav aria-label="Site">${links}</nav></header>
${body}
${foot ? `<footer class="foot"><nav aria-label="Foot"><a href="/docs/">Docs</a><a href="${GITHUB}">GitHub</a></nav><a class="runta" href="${RUNTA}"><img src="/img/runta.png" width="18" height="18" alt="" /><span>Powered by <b>Runta</b></span></a></footer>` : ""}
${scripts}
</body>
</html>
`;
}
