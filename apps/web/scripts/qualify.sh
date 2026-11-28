#!/usr/bin/env bash
# NORTHSTAR 5.0.0 project qualification (A-1): the same steps, in the same order, with the same commands as
# .github/workflows/northstar-web-qualification.yml. Run from anywhere inside a Git checkout with npm registry access
# (a GitHub Codespace is the intended place):
#   bash apps/web/scripts/qualify.sh
# It writes apps/web/qualification-<short-sha>.log. Every step runs even if an earlier one fails, and the final RESULT
# line is PASSED only if every step passed. Nothing is skipped silently: a step that cannot run is a FAIL.
set -uo pipefail
cd "$(dirname "$0")/.."
SHA="$(git rev-parse HEAD)"
TREE="$(git rev-parse 'HEAD^{tree}')"
LOG="qualification-${SHA:0:7}.log"
FAILED=0
# As in GitHub Actions: Playwright starts its own fresh `vite preview` of this build and never reuses a running server
# (so a `npm run dev` left running in another terminal cannot answer for the build under test).
export CI=1
# The preview-identity journey checks that the build names exactly this commit (CI sets the same variable).
export NORTHSTAR_EXPECT_COMMIT="$SHA"
exec > >(tee "$LOG") 2>&1
echo "NORTHSTAR qualification"
echo "commit:  $SHA"
echo "tree:    $TREE"
echo "branch:  $(git rev-parse --abbrev-ref HEAD)"
echo "node:    $(node --version)   npm (before step 2): $(npm --version)   os: $(uname -sm)"
echo "codespace: ${CODESPACES:-no}"
echo "started: $(date -u +%FT%TZ)"
step() {
  local name="$1"; shift
  echo; echo "=== $name"; echo "\$ $*"
  "$@"; local code=$?
  if [ "$code" -eq 0 ]; then echo "=== PASS: $name"; else echo "=== FAIL: $name (exit $code)"; FAILED=1; fi
}
clean_tree() { local n; n="$(git status --porcelain | wc -l | tr -d ' ')"; echo "changed paths: $n"; git status --porcelain | head -n 20; [ "$n" -eq 0 ]; }
node_22() { node --version | grep -Eq '^v22\.'; }
npm_as_ci() { [ "$(npm --version)" = "11.6.2" ] || npm install --global npm@11.6.2; echo "npm $(npm --version)"; [ "$(npm --version)" = "11.6.2" ]; }

# Preconditions that make the log valid evidence for exactly this commit and tree.
step "Working tree is clean (the log must describe exactly $SHA)" clean_tree
step "Node.js 22, as CI (actions/setup-node node-version 22)" node_22
# CI steps, in order.
step "Update npm installer (CI: npm install --global npm@11.6.2)" npm_as_ci
step "Install dependencies from lockfile" npm ci --no-audit --no-fund
step "Typecheck (tsc -b)" npm run typecheck
step "Architecture, persistence-boundary and scope guard" npm run check:architecture
step "Production dependency audit" npm audit --omit=dev --audit-level=high
echo; echo "=== Development dependency advisories (report only, as in CI)"; npm audit 2>&1 | tail -n 30 || true
step "Domain tests (Vitest)" npm run test
step "Production build (tsc -b && vite build)" npm run build
step "Bundle budget" npm run check:bundle
step "Install ephemeral Playwright test runner" npm install --no-save --package-lock=false @playwright/test@1.56.1
# --with-deps installs Chromium's operating-system libraries too (apt, via sudo in a Codespace), exactly as CI does.
step "Install Chromium and its system dependencies" npx playwright install --with-deps chromium
step "Browser qualification (default build; only the CSP journey skips without a policy, as in CI)" npx playwright test
step "Build with the opt-in CSP" env NORTHSTAR_CSP=enforce npm run build
step "Browser qualification (CSP enforced)" npx playwright test
step "Working tree is still clean after qualification" clean_tree
echo; echo "finished: $(date -u +%FT%TZ)"
echo "commit:  $SHA"
echo "tree:    $TREE"
if [ "$FAILED" -eq 0 ]; then echo "RESULT: ALL STEPS PASSED for commit $SHA tree $TREE"; else echo "RESULT: ONE OR MORE STEPS FAILED for commit $SHA tree $TREE"; fi
exit "$FAILED"
