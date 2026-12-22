import { defineConfig } from "vite";

// Tauri serves the built page from ../dist; in development it loads this server (tauri.conf.json devUrl).
export default defineConfig({
  clearScreen: false,
  server: { port: 5183, strictPort: true },
  build: { outDir: "dist", target: "safari16" },
});
