import { defineConfig } from "vitest/config";

export default defineConfig({ test: { include: ["packages/*/src/**/*.test.ts", "site/audit/**/*.test.ts", "apps/desktop/src/**/*.test.ts"] } });
