// The docs: one Markdown file per page in content/docs/, about using the app. The details, and the terminal, are on GitHub.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { marked } from "marked";
import { DOWNLOAD, GITHUB, page } from "./layout.mjs";

const content = join(dirname(fileURLToPath(import.meta.url)), "..", "content", "docs");

/** The pages, in reading order. `slug` is the folder under /docs/ ("" is /docs/ itself). */
const DOCS = [
  { slug: "", file: "get-started", title: "Get started", summary: "Install Open Mic on your Mac, check your agent and run its first test." },
  { slug: "testing", title: "What happens in a test", summary: "Who talks to your agent, how it is graded, and how it gets fixed." },
  { slug: "privacy-and-cost", title: "Privacy and cost", summary: "Where your code and keys go, and what you pay for." },
  { slug: "help", title: "If something goes wrong", summary: "The app won't open, a test can't run, and other answers." },
];
const to = (slug) => (slug ? `/docs/${slug}/` : "/docs/");

const slugify = (html) =>
  html
    .toLowerCase()
    .replace(/<[^>]+>|&[a-z0-9#]+;/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

function render(doc, at) {
  const renderer = new marked.Renderer();
  renderer.heading = function ({ tokens, depth }) {
    const html = this.parser.parseInline(tokens);
    return depth === 1 ? `<h1>${html}</h1>\n` : `<h${depth} id="${slugify(html)}">${html}</h${depth}>\n`;
  };
  const text = readFileSync(join(content, `${doc.file ?? doc.slug}.md`), "utf8").replaceAll("](download:)", `](${DOWNLOAD})`);
  const html = marked.parse(text, { renderer, gfm: true });
  const next = DOCS[at + 1];
  const body = `<div class="docs">
  <nav class="side" aria-label="Docs">${DOCS.map((p) => `<a href="${to(p.slug)}"${p === doc ? ' aria-current="page"' : ""}>${p.title}</a>`).join("")}<a class="out" href="${GITHUB}/tree/main/docs">More detail on GitHub</a></nav>
  <main class="doc">
    ${html}
    ${next ? `<a class="onward" href="${to(next.slug)}">Next: ${next.title}</a>` : ""}
  </main>
</div>`;
  return { path: `${to(doc.slug).slice(1)}index.html`, html: page({ title: doc.title, description: doc.summary, path: to(doc.slug), body }) };
}

export const docsPages = () => DOCS.map(render);
