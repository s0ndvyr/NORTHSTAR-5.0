#!/usr/bin/env node
// `npm run dev:server` (5.0.5.2): the app with its development backend, on a local machine or in GitHub Codespaces.
//   1. starts the northstar-505 Worker in the LOCAL Cloudflare runtime (apps/worker/scripts/dev-server.sh: local D1,
//      simulated provider, AI off; never the deployed Worker or its database);
//   2. waits for its /health answer;
//   3. starts `vite` with NORTHSTAR_DEV_BACKEND, so the dev server forwards the NORTHSTAR API path to that Worker only.
// Extra arguments go to vite (for example `npm run dev:server -- --host 0.0.0.0`). Ctrl+C stops both.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const web = fileURLToPath(new URL("..", import.meta.url));
const worker = fileURLToPath(new URL("../../worker", import.meta.url));
const port = process.env.NORTHSTAR_DEV_WORKER_PORT || "8787";
const backend = `http://127.0.0.1:${port}`;

if (!existsSync(`${worker}/node_modules/wrangler`)) {
  console.error("[northstar-dev] the Worker's dependencies are missing: run `npm ci` in apps/worker first.");
  process.exit(1);
}

const children = [];
const stop = code => { for (const child of children) if (child.exitCode === null) child.kill("SIGTERM"); process.exit(code); };
process.on("SIGINT", () => stop(130));
process.on("SIGTERM", () => stop(143));

const server = spawn("bash", ["scripts/dev-server.sh"], { cwd: worker, stdio: "inherit", env: { ...process.env, NORTHSTAR_DEV_WORKER_PORT: port } });
children.push(server);
server.on("exit", code => { console.error(`[northstar-dev] the local Worker stopped (${code}).`); stop(code ?? 1); });

const deadline = Date.now() + 120_000;
for (;;) {
  try {
    const response = await fetch(`${backend}/api/northstar/v1/health`);
    const body = await response.json();
    if (body?.worker === "northstar-505" && body.ok === true) { console.error(`[northstar-dev] local Worker ${body.version} is ready.`); break; }
  } catch { /* not listening yet */ }
  if (Date.now() > deadline) { console.error("[northstar-dev] the local Worker did not answer within 2 minutes."); stop(1); }
  await new Promise(resolve => setTimeout(resolve, 500));
}

const vite = spawn(process.execPath, [`${web}/node_modules/vite/bin/vite.js`, ...process.argv.slice(2)], { cwd: web, stdio: "inherit", env: { ...process.env, NORTHSTAR_DEV_BACKEND: backend, NORTHSTAR_BFF: "" } });
children.push(vite);
vite.on("exit", code => stop(code ?? 0));
