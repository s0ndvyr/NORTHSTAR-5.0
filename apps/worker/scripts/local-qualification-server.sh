#!/usr/bin/env bash
# Starts the northstar-505 Worker in the LOCAL Cloudflare runtime for browser journeys (apps/web/e2e/worker.pw.mjs):
# a fresh local D1 database with the real migrations, the simulated provider (never Canvas; refused on any non-local
# origin), and a test-only owner passphrase. No Cloudflare account, no network, no deployment.
set -euo pipefail
cd "$(dirname "$0")/.."
export WRANGLER_SEND_METRICS=false
STATE=.wrangler/local-qualification
rm -rf "$STATE"
mkdir -p "$STATE"
node scripts/local-qualification-env.mjs > "$STATE.env"
CI=1 npx wrangler d1 migrations apply DB --local --persist-to "$STATE" >/dev/null
exec npx wrangler dev --local --persist-to "$STATE" --ip 127.0.0.1 --port "${PORT:-8788}" --env-file "$STATE.env" \
  --var NORTHSTAR_BFF_MODE:simulated --var "NORTHSTAR_PUBLIC_ORIGIN:http://127.0.0.1:${PORT:-8788}" --show-interactive-dev-session=false
