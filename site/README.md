# open-mic.dev

About the Mac app, for people who have never heard of it. The first page (paste a repo, see what could go wrong; below it, how it works and the download), four short docs pages, and a recorded test. The terminal and the technical details are in the repo's `docs/`, not here. Plain HTML, one stylesheet, a few lines of script.

```bash
npm install
npm run dev      # http://localhost:4321, rebuilt on every page load
npm run build    # writes dist/
npm run check    # builds, then checks every local link, image and #heading in dist/
```

| Path | What it is |
| --- | --- |
| `build.mjs` | The build: pages from `src/`, files from `public/`, docs from `content/docs/`. |
| `src/` | The pages and the layout. `first.mjs` is the first page; `brand.mjs` draws the icon. |
| `content/docs/` | The docs, one Markdown file per page. `](download:)` links to the app. |
| `public/` | Files copied as they are: the stylesheet, the first page's script, the images, and the demo. `img/app.png` is the app playing its own sample run. `film/` is the intro film at 1080p, and its frame at 29.3 s for the picture. |
| `public/img/faces/` | The agent's robot and the simulated users' faces: DiceBear's Voxel Bot and Lorelei styles (both CC0), with the same options the watch page uses (`packages/progress-page/src/face.tsx`). |
| `public/demo/run/` | The watch page's replay of a recorded run: a copy of the product's own demo build. |

## Deploying on Vercel

Set one thing in the Vercel project: **Root Directory** = `site`. The rest comes from `vercel.json` here:

| Setting | Value |
| --- | --- |
| Framework Preset | Other |
| Install Command | `npm install` |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Trailing slash | on: `/docs` redirects to `/docs/` |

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
either, the examples open and nothing new is read. `AUDIT_DAY_USD` caps what a day of audits may cost (10 by default). Locally,
`node build.mjs --serve` keeps audits in `AUDIT_DIR`, or a temporary folder.
