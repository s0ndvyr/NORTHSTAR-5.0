import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.pw.mjs",
  fullyParallel: false,
  reporter: "list",
  // The simulated provider fixture has ONE global scenario (server/fixtures/fixture-canvas.ts). Journeys that switch it or
  // connect to it must never run at the same time, or one file's "baseline" can reset another file's scenario mid-test
  // (2026-12-01: J52 and J58 failed in the 5.0.2 qualification run for exactly this reason after coursework.pw.mjs was
  // added). They run in one project, one at a time; every other journey still runs in parallel.
  projects: [
    { name: "workspace", testIgnore: ["**/worker.pw.mjs", "**/provider.pw.mjs", "**/recovery-acceptance.pw.mjs", "**/coursework.pw.mjs", "**/library.pw.mjs", "**/event-editing.pw.mjs", "**/data-source.pw.mjs", "**/personal-token.pw.mjs", "**/worker-personal-token.pw.mjs"] },
    { name: "simulated-provider", testMatch: ["**/provider.pw.mjs", "**/recovery-acceptance.pw.mjs", "**/coursework.pw.mjs", "**/library.pw.mjs", "**/event-editing.pw.mjs", "**/data-source.pw.mjs"], workers: 1 },
    // 5.0.5.4: the same build against a second preview server whose simulated BFF runs in personal-token mode (one
    // credential per server, so one journey at a time).
    { name: "personal-token", testMatch: ["**/personal-token.pw.mjs"], workers: 1, use: { baseURL: "http://127.0.0.1:4174" } },
  ],
  use: {
    baseURL: "http://127.0.0.1:4173",
    headless: true,
    trace: "retain-on-failure",
  },
  webServer: [{
    command: "npm run preview -- --host 127.0.0.1 --port 4173 --strictPort",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
    // The simulated provider BFF (never Canvas) is mounted so provider journeys can run; it is inert until connected.
    env: { NORTHSTAR_BFF: "simulated" },
  }, {
    command: "npm run preview -- --host 127.0.0.1 --port 4174 --strictPort",
    url: "http://127.0.0.1:4174",
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
    // Simulated provider in personal-token mode: accepts only the synthetic development token. Never Canvas.
    env: { NORTHSTAR_BFF: "simulated", NORTHSTAR_CANVAS_AUTH: "personal-token" },
  }],
});
