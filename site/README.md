# open-mic.dev

The first page (paste a repo, see what could go wrong), how it works, the docs and the recorded demo. A static site: plain HTML, one stylesheet, a few lines of script.

```bash
npm install
npm run dev      # http://localhost:4321, rebuilt on every page load
npm run build    # writes dist/
npm run check    # builds, then checks every local link, image and #heading in dist/
```

| Path | What it is |
| --- | --- |
| `build.mjs` | The build: pages from `src/`, files from `public/`, docs from `content/docs/`. |
| `src/` | The pages and the layout. `brand.mjs` draws the mark, the wordmark, the hero's microphone and the crowd. |
| `content/docs/` | The docs, one Markdown file per page. |
| `public/` | Files copied as they are: the stylesheet, the images, and the demo. The two terminal pictures (`img/tui-*.png`) are captures of the real Run view on the sample airline agent. |
| `public/img/faces/` | The agent's robot and the simulated users' faces in the hero: DiceBear's Voxel Bot and Lorelei styles (both CC0), with the same options the watch page uses (`packages/progress-page/src/face.tsx`). |
| `public/demo/run/` | The watch page's replay of a recorded run: a copy of the product's own demo build. |

## Deploying on Vercel

Set one thing in the Vercel project: **Root Directory** = `site`. The rest comes from `vercel.json` here:

| Setting | Value |
| --- | --- |
| Framework Preset | Other |
| Install Command | `npm install` |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Trailing slash | on: `/docs` redirects to `/docs/`, which the pages' relative links rely on |

`www.open-mic.dev` redirects to `open-mic.dev`. That is set on the domain in the Vercel project (Settings → Domains), not in `vercel.json`.

## Refreshing the demo

The replay under `public/demo/run/` is built from `packages/progress-page` and copied here, so the site builds on its
own. To refresh it after the watch page or the recording changes, from the repo's root:

```bash
(cd packages/progress-page && VITE_DEMO=1 npx vite build --outDir ../../site/public/demo/run --emptyOutDir)
```

## The audit

`api/audit.mjs` is the site's one function: `POST {repo}` reads a public repo and streams the steps, `GET ?repo=owner/name`
answers a saved audit, which is how the app gets it. Live, it needs `OPENAI_API_KEY` and Vercel Blob storage; without
storage it refuses to run there. `AUDIT_DAY_USD` caps what a day of audits may cost (10 by default). Locally,
`node build.mjs --serve` keeps audits in `AUDIT_DIR`, or a temporary folder.
