import { defineConfig } from "@playwright/test";

// 5.0.5 local integration journeys: the built app served by the northstar-505 Worker in the LOCAL Cloudflare runtime
// (wrangler dev --local, local D1, simulated provider). Not a deployment; no Cloudflare account; no Canvas.
// 5.0.5.4 Stage D: a second local Worker in personal-token mode (port 8789) runs the owner-session journeys that only
// the Worker can show (reauthentication), with a random test-only credential key.
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: { headless: true, trace: "retain-on-failure" },
  projects: [
    { name: "worker", testMatch: "**/worker.pw.mjs", use: { baseURL: "http://127.0.0.1:8788" } },
    { name: "worker-personal-token", testMatch: "**/worker-personal-token.pw.mjs", use: { baseURL: "http://127.0.0.1:8789" } },
  ],
  webServer: [
    {
      command: "../worker/scripts/local-qualification-server.sh",
      url: "http://127.0.0.1:8788/api/northstar/v1/health",
      reuseExistingServer: false,
      timeout: 90_000,
      env: { PORT: "8788" },
    },
    {
      command: "../worker/scripts/local-qualification-server.sh",
      url: "http://127.0.0.1:8789/api/northstar/v1/health",
      reuseExistingServer: false,
      timeout: 90_000,
      env: { PORT: "8789", NORTHSTAR_LOCAL_CANVAS_AUTH: "personal-token" },
    },
  ],
});
