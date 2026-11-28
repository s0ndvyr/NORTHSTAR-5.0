#!/usr/bin/env bash
# NORTHSTAR 5.0.0 project qualification: the same sequence as .github/workflows/northstar-web-qualification.yml.
# Run from anywhere inside the repository on a machine with npm registry access:
#   bash apps/web/scripts/qualify.sh
# It writes apps/web/qualification-<short-sha>.log. Send that file back with the full commit SHA it names.
set -uo pipefail
cd "$(dirname "$0")/.."
SHA="$(git rev-parse HEAD)"
LOG="qualification-${SHA:0:7}.log"
FAILED=0
# As in GitHub Actions: Playwright starts its own fresh `vite preview` of this build and never reuses a running server.
export CI=1
exec > >(tee "$LOG") 2>&1
echo "NORTHSTAR qualification"
echo "commit:  $SHA"
echo "tree:    $(git rev-parse HEAD^{tree})"
echo "branch:  $(git rev-parse --abbrev-ref HEAD)"
echo "dirty:   $(git status --porcelain | wc -l | tr -d ' ') changed paths (must be 0)"
echo "node:    $(node --version)   npm: $(npm --version)   os: $(uname -sm)"
echo "started: $(date -u +%FT%TZ)"
step() {
  local name="$1"; shift
  echo; echo "=== $name"; echo "\$ $*"
  if "$@"; then echo "=== PASS: $name"; else echo "=== FAIL: $name (exit $?)"; FAILED=1; fi
}
step "Install dependencies from lockfile" npm ci --no-audit --no-fund
step "Typecheck (tsc -b)" npm run typecheck
step "Architecture, persistence-boundary and scope guard" npm run check:architecture
step "Production dependency audit" npm audit --omit=dev --audit-level=high
echo; echo "=== Development dependency advisories (report only, as in CI)"; npm audit 2>&1 | tail -n 30 || true
step "Domain tests (Vitest)" npm run test
step "Production build (tsc -b && vite build)" npm run build
step "Bundle budget" npm run check:bundle
step "Install ephemeral Playwright test runner" npm install --no-save --package-lock=false @playwright/test@1.56.1
step "Install Chromium" npx playwright install chromium
step "Browser qualification (default build)" npx playwright test
step "Build with the opt-in CSP" env NORTHSTAR_CSP=enforce npm run build
step "Browser qualification (CSP enforced)" npx playwright test
echo; echo "finished: $(date -u +%FT%TZ)"
if [ "$FAILED" -eq 0 ]; then echo "RESULT: ALL STEPS PASSED for $SHA"; else echo "RESULT: ONE OR MORE STEPS FAILED for $SHA"; fi
exit "$FAILED"
