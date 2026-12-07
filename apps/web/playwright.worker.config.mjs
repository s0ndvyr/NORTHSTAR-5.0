import { defineConfig } from "@playwright/test";

// 5.0.5 local integration journeys: the built app served by the northstar-505 Worker in the LOCAL Cloudflare runtime
// (wrangler dev --local, local D1, simulated provider). Not a deployment; no Cloudflare account; no Canvas.
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/worker.pw.mjs",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: { baseURL: "http://127.0.0.1:8788", headless: true, trace: "retain-on-failure" },
  webServer: {
    command: "../worker/scripts/local-qualification-server.sh",
    url: "http://127.0.0.1:8788/api/northstar/v1/health",
    reuseExistingServer: false,
    timeout: 90_000,
    env: { PORT: "8788" },
  },
});
