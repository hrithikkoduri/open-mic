import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// OPEN_MIC_PROGRESS=http://127.0.0.1:<port> points the dev server at a running progress server (npm run dev:live).
const progress = process.env.OPEN_MIC_PROGRESS;
export default defineConfig({ base: "./", plugins: [react()], ...(progress && { server: { proxy: { "/api": progress } } }) });
