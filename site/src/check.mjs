// The site's first page: paste a repo, see what could go wrong, open it in the app. The page itself is public/check.js; every
// /owner/name address serves this same file (vercel.json), so an audit can be linked to.
import { GITHUB, SITE } from "./layout.mjs";

const TITLE = "Open Mic: find what breaks your AI agent";
const ABOUT = "Paste its GitHub link. We read the code and show you what could go wrong for your users.";

export const check = () => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="color-scheme" content="dark" />
<title>${TITLE}</title>
<meta name="description" content="${ABOUT}" />
<meta property="og:type" content="website" />
<meta property="og:title" content="${TITLE}" />
<meta property="og:description" content="${ABOUT}" />
<meta property="og:url" content="${SITE}/" />
<meta property="og:image" content="${SITE}/img/og.png" />
<meta name="twitter:card" content="summary_large_image" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono:wght@400;500&display=swap" rel="stylesheet" />
<link rel="stylesheet" href="/check.css" />
</head>
<body>
<header class="top"><a href="/" aria-label="Open Mic, home"><img src="/img/wordmark.svg" height="21" alt="Open Mic" /></a><nav><a href="/how-it-works/" data-page>How it works</a><a href="/docs/" data-page>Docs</a><a href="${GITHUB}" target="_blank" rel="noreferrer">GitHub</a></nav></header>
<main id="page"></main>
<noscript><p class="fine">This page needs JavaScript to read a repo. <a href="/how-it-works/">How Open Mic works</a> doesn't.</p></noscript>
<script type="module" src="/check.js"></script>
</body>
</html>
`;
