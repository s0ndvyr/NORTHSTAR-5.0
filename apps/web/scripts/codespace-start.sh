#!/usr/bin/env bash
# Starts the NORTHSTAR development app in a GitHub Codespace with no terminal work (devcontainer postStartCommand):
# `npm run dev:server` (the app on port 5173, with the local northstar-505 Worker behind it on 127.0.0.1:8787, local D1,
# simulated Canvas provider, AI off) runs in the background. Open the forwarded port labelled "NORTHSTAR app".
# The development owner passphrase comes from the Codespaces secret NORTHSTAR_DEV_OWNER_PASSPHRASE (set in GitHub in the
# browser), never from a terminal prompt. Log: /tmp/northstar-dev.log. Safe to run again: it does nothing if running.
set -euo pipefail
cd "$(dirname "$0")/.."
LOG=/tmp/northstar-dev.log
if curl -fsS -o /dev/null --max-time 2 http://127.0.0.1:5173/ 2>/dev/null; then
  echo "[northstar-dev] the NORTHSTAR app is already running on port 5173."
  exit 0
fi
[ -d node_modules ] || npm ci --no-audit --no-fund
[ -d ../worker/node_modules ] || npm --prefix ../worker ci --no-audit --no-fund
# --strictPort: always 5173 (the one forwarded port), never a silently different one.
nohup setsid npm run dev:server -- --strictPort > "$LOG" 2>&1 < /dev/null &
echo "[northstar-dev] starting the NORTHSTAR app on port 5173 (log: $LOG)."
