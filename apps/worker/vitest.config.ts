import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 120_000,
    // One local runtime at a time: the harness starts workerd, which is heavy.
    fileParallelism: false,
    env: { WRANGLER_SEND_METRICS: "false" },
  },
});
