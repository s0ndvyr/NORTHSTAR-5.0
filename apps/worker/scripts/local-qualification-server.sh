#!/usr/bin/env bash
# Starts the northstar-505 Worker in the LOCAL Cloudflare runtime for browser journeys (apps/web/e2e/worker.pw.mjs):
# a fresh local D1 database with the real migrations, the simulated provider (never Canvas; refused on any non-local
# origin), and a test-only owner passphrase. No Cloudflare account, no network, no deployment.
# NORTHSTAR_LOCAL_CANVAS_AUTH=personal-token starts it in personal-token mode with a random, test-only credential key.
set -euo pipefail
cd "$(dirname "$0")/.."
export WRANGLER_SEND_METRICS=false
# One state directory per port, so two local servers (OAuth and personal-token mode, 5.0.5.4) never share a database.
STATE=.wrangler/local-qualification-${PORT:-8788}
rm -rf "$STATE" "$STATE.log"
mkdir -p "$STATE"
node scripts/local-qualification-env.mjs > "$STATE.env"
CI=1 npx wrangler d1 migrations apply DB --local --persist-to "$STATE" >/dev/null
# Everything the Worker logs is also kept in $STATE.log, so journeys can check the server's own logs (never a token).
exec > >(tee -a "$STATE.log") 2>&1
exec npx wrangler dev --local --persist-to "$STATE" --ip 127.0.0.1 --port "${PORT:-8788}" --env-file "$STATE.env" \
  --var NORTHSTAR_BFF_MODE:simulated --var NORTHSTAR_ENVIRONMENT:local --var "NORTHSTAR_PUBLIC_ORIGIN:http://127.0.0.1:${PORT:-8788}" \
  --var "NORTHSTAR_CANVAS_AUTH:${NORTHSTAR_LOCAL_CANVAS_AUTH:-}" --show-interactive-dev-session=false
