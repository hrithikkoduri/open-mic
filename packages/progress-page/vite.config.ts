import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// OPEN_MIC_PROGRESS=http://127.0.0.1:<port> points the dev server at a running progress server (npm run dev:live).
// For a run on Runta, OPEN_MIC_PROGRESS is the watch page's address without its ?t=…, and OPEN_MIC_PROGRESS_TOKEN is
// that token: the dev server sends it as the cookie, so the local page's own address never carries it.
const progress = process.env.OPEN_MIC_PROGRESS;
const token = process.env.OPEN_MIC_PROGRESS_TOKEN;
export default defineConfig({
  base: "./",
  plugins: [react()],
  ...(progress && { server: { proxy: { "/api": { target: progress, changeOrigin: true, ...(token && { headers: { cookie: `open_mic_t=${token}` } }) } } } }),
});
