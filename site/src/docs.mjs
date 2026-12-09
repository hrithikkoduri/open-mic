// The docs: one Markdown file per page in content/docs/, a sidebar, and next/previous at the foot.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { marked } from "marked";
import { page } from "./layout.mjs";
import { runMap } from "./parts.mjs";

const content = join(dirname(fileURLToPath(import.meta.url)), "..", "content", "docs");

/** The pages, in reading order. `slug` is the folder under /docs/ ("" is /docs/ itself). */
export const DOCS = [
  {
    group: "Start",
    pages: [
      { slug: "", file: "index", title: "Overview", summary: "What Open Mic is, in one page." },
      { slug: "quick-start", title: "Quick start", summary: "Install it, open it in your agent's repo, and let Claude Code walk you through." },
      { slug: "how-a-run-goes", title: "How a run goes", summary: "Audit, plan, Runta, rounds, pull request: what happens at each step, and where." },
    ],
  },
  {
    group: "The simulated world",
    pages: [
      { slug: "simulated-world", title: "Users, tasks and services", summary: "The three things your agent meets, and the dials that make them harder." },
      { slug: "the-judge", title: "The judge", summary: "How a conversation is graded, and how blame decides what gets fixed." },
      { slug: "rounds-and-fixes", title: "Rounds and fixes", summary: "What a round runs, when the rounds stop, the budget and the token-saving check." },
    ],
  },
  {
    group: "Using it",
    pages: [
      { slug: "the-plan-form", title: "The plan form", summary: "Tick, untick and tune the plan before anything is spent." },
      { slug: "the-watch-page", title: "The watch page", summary: "The run in a browser, live or replayed, for anyone with the link." },
      { slug: "commands", title: "Commands", summary: "Every open-mic command." },
    ],
  },
  {
    group: "Reference",
    pages: [
      { slug: "keys-and-safety", title: "Keys and safety", summary: "Where every key lives, what each computer can reach, and how to remove it all." },
      { slug: "your-repo", title: "What it leaves in your repo", summary: "Nothing you have to merge: the files Open Mic keeps in your folder, the agent config and the adapter." },
      { slug: "architecture", title: "Architecture", summary: "The two computers, what runs where, and the packages." },
    ],
  },
];
const ALL = DOCS.flatMap((g) => g.pages);

const slugify = (text) =>
  text
    .toLowerCase()
    .replace(/<[^>]+>/g, "")
    .replace(/&[a-z]+;/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

function render(doc) {
  const here = doc.slug ? "../" : ""; // from this page back to /docs/
  const root = doc.slug ? "../../" : "../";
  const to = (slug) => (slug ? `${here}${slug}/` : here || "./");
  let md = readFileSync(join(content, `${doc.file ?? doc.slug}.md`), "utf8");
  md = md
    .replace(/\]\(docs:([a-z-]*)(#[a-z0-9-]+)?\)/g, (_, slug, hash = "") => `](${to(slug)}${hash})`)
    .replace(/\]\(site:demo\)/g, `](${root}demo/)`)
    .replace(/\]\(img:([a-z0-9.-]+)\)/g, `](${root}img/$1)`);

  const renderer = new marked.Renderer();
  renderer.heading = function ({ tokens, depth }) {
    const html = this.parser.parseInline(tokens);
    return depth === 1 ? `<h1>${html}</h1>\n` : `<h${depth} id="${slugify(html)}">${html}</h${depth}>\n`;
  };
  renderer.table = function (token) {
    return `<div class="table">${marked.Renderer.prototype.table.call(this, token)}</div>\n`;
  };
  let html = marked.parse(md, { renderer, gfm: true });
  html = html
    .replace("<p><!-- map --></p>", runMap(root))
    .replace("<!-- map -->", runMap(root))
    .replace(
      /(<p>)?<!-- pages -->(<\/p>)?/,
      DOCS.map((g) => `<p class="label">${g.group}</p><ul class="toc">${g.pages.filter((p) => p.slug).map((p) => `<li><a href="${to(p.slug)}">${p.title}</a><span>${p.summary}</span></li>`).join("")}</ul>`).join(""),
    );

  const at = ALL.indexOf(doc);
  const [prev, next] = [ALL[at - 1], ALL[at + 1]];
  const side = DOCS.map((g) => `<p class="label">${g.group}</p><ul>${g.pages.map((p) => `<li><a href="${to(p.slug)}"${p === doc ? ' aria-current="page"' : ""}>${p.title}</a></li>`).join("")}</ul>`).join("");
  const body = `<div class="wrap docs">
  <details class="side" open>
    <summary>Docs · ${doc.title}</summary>
    <nav aria-label="Docs">${side}</nav>
  </details>
  <script>if (matchMedia("(max-width: 900px)").matches) document.querySelector(".side").open = false;</script>
  <main class="doc">
    ${html}
    <nav class="pager" aria-label="More docs">
      ${prev ? `<a href="${to(prev.slug)}" rel="prev"><span class="label">Before this</span>${prev.title}</a>` : "<span></span>"}
      ${next ? `<a href="${to(next.slug)}" rel="next"><span class="label">Next</span>${next.title}</a>` : "<span></span>"}
    </nav>
  </main>
</div>`;
  return { path: `docs/${doc.slug ? `${doc.slug}/` : ""}index.html`, html: page({ title: doc.slug ? doc.title : "Docs", description: doc.summary, path: `/docs/${doc.slug ? `${doc.slug}/` : ""}`, root, section: "docs", body }) };
}

export const docsPages = () => ALL.map(render);
