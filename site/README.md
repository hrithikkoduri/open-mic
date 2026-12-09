# open-mic.dev

The landing page, the docs and the recorded demo. A static site: plain HTML, one stylesheet, a few lines of script.

```bash
npm install
npm run dev      # http://localhost:4321, rebuilt on every page load
npm run build    # writes dist/
```

| Path | What it is |
| --- | --- |
| `build.mjs` | The build: pages from `src/`, files from `public/`, docs from `content/docs/`. |
| `src/` | The pages and the layout. `brand.mjs` draws the mark and the wordmark. |
| `content/docs/` | The docs, one Markdown file per page. |
| `public/` | Files copied as they are: the stylesheet, the images, and the demo. |
| `public/demo/run/` | The watch page's replay of a recorded run: a copy of the product's own demo build. |

## Deploying on Vercel

| Setting | Value |
| --- | --- |
| Root Directory | `site` |
| Framework Preset | Other |
| Install Command | `npm install` |
| Build Command | `npm run build` |
| Output Directory | `dist` |

## Refreshing the demo

The replay under `public/demo/run/` is built from `packages/progress-page` and copied here, so the site builds on its
own. To refresh it after the watch page or the recording changes, from the repo's root:

```bash
(cd packages/progress-page && VITE_DEMO=1 npx vite build --outDir ../../site/public/demo/run --emptyOutDir)
```
