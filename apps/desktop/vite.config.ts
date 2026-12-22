import { cpSync, createReadStream, existsSync, statSync } from "node:fs";
import { join } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/** The site's recorded watch page at /demo-watch/, so the sample run has a watch page to open: served in development, copied into a build. */
const demoWatch = (): Plugin => ({
  name: "demo-watch",
  closeBundle() {
    cpSync(join(__dirname, "../../site/public/demo/run"), join(__dirname, "dist/demo-watch"), { recursive: true });
  },
  configureServer(server) {
    const root = join(__dirname, "../../site/public/demo/run");
    server.middlewares.use("/demo-watch", (req, res, next) => {
      const path = join(root, (req.url ?? "/").split("?")[0].replace(/\/$/, "/index.html"));
      if (!path.startsWith(root) || !existsSync(path) || !statSync(path).isFile()) return next();
      if (path.endsWith(".js")) res.setHeader("content-type", "text/javascript");
      if (path.endsWith(".css")) res.setHeader("content-type", "text/css");
      if (path.endsWith(".html")) res.setHeader("content-type", "text/html");
      createReadStream(path).pipe(res);
    });
  },
});

// Tauri serves the built page from ../dist; in development it loads this server (tauri.conf.json devUrl).
export default defineConfig({
  clearScreen: false,
  plugins: [react(), demoWatch()],
  // One React: the code shared with the watch page (packages/progress-page) would otherwise bring the repo root's copy
  // into a build beside this app's own, and hooks called through the second copy fail.
  resolve: { dedupe: ["react", "react-dom"], alias: { "@watch": join(__dirname, "../../packages/progress-page/src"), "@open-mic/core": join(__dirname, "../../packages/core/src/watch.ts") } },
  // Polling: npm doesn't run fsevents' install script here, and without it the server never sees a file change.
  server: { port: 5183, strictPort: true, fs: { allow: ["../.."] }, watch: { usePolling: true, interval: 250 } },
  build: { outDir: "dist", target: "safari16" },
});
