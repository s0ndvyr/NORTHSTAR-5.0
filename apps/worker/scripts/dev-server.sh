#!/usr/bin/env bash
# Development backend (5.0.5.2): the northstar-505 Worker in the LOCAL Cloudflare runtime, for `npm run dev:server` in
# apps/web (local machine or GitHub Codespaces). Its D1 database lives in .wrangler/dev-state on this machine and keeps
# your development data between runs; it is never the deployed database. No Cloudflare account and no deployment are used.
# Canvas runs as the SIMULATED provider (test data, never Canvas); AI is off (there is no AI binding in development).
set -euo pipefail
cd "$(dirname "$0")/.."
export WRANGLER_SEND_METRICS=false
PORT="${NORTHSTAR_DEV_WORKER_PORT:-8787}"
STATE=.wrangler/dev-state
mkdir -p "$STATE" ../web/dist
node scripts/dev-vars.mjs --ensure
CI=1 npx wrangler d1 migrations apply DB --local --persist-to "$STATE" >/dev/null
echo "[northstar-dev] local Worker on http://127.0.0.1:$PORT (local D1 in apps/worker/$STATE; simulated provider; AI off)"
exec npx wrangler dev --local --persist-to "$STATE" --ip 127.0.0.1 --port "$PORT" --env-file .wrangler/dev-server.env \
  --var NORTHSTAR_BFF_MODE:simulated --var "NORTHSTAR_PUBLIC_ORIGIN:http://127.0.0.1:$PORT" --show-interactive-dev-session=false
