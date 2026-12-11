import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "frontend/tests",
  workers: 1,
  retries: 0,
  timeout: 30000,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:8800",
    viewport: { width: 1600, height: 1050 },
    reducedMotion: "reduce",
    launchOptions: { chromiumSandbox: process.env.GITHUB_ACTIONS !== "true" },
  },
  webServer: {
    command: "node scripts/test-stack.mjs",
    url: "http://127.0.0.1:8800/api/health",
    timeout: 90000,
    reuseExistingServer: false,
    gracefulShutdown: { signal: "SIGTERM", timeout: 20000 },
  },
});
