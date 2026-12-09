# open-mic.dev

The landing page, the docs and the recorded demo. A static site: plain HTML, one stylesheet, a few lines of script.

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
