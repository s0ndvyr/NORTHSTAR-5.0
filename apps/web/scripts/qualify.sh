#!/usr/bin/env bash
# NORTHSTAR 5.0.x project qualification (A-1 in 5.0.0; Phase 5.0.1 gate; Phase 5.0.2 adds the O-2 verification-build run): the same steps, in the same order, with the same commands as
# .github/workflows/northstar-web-qualification.yml. Run from anywhere inside a Git checkout with npm registry access
# (a GitHub Codespace is the intended place):
#   bash apps/web/scripts/qualify.sh
# It writes apps/web/qualification-<short-sha>.log. Preconditions (Node 22, generated outputs ignored, clean tree) stop
# the run if they fail. After that every step runs even if an earlier one fails, and the final RESULT line is PASSED
# only if every step passed. Nothing is skipped silently: a step that cannot run is a FAIL.
set -uo pipefail
# Wrangler runs only locally here (Worker tests, dry run, local journeys); its anonymous usage telemetry stays off.
export WRANGLER_SEND_METRICS=false
SCRIPT="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
cd "$(dirname "$SCRIPT")/.."
# shellcheck source=qualify-lib.sh
. scripts/qualify-lib.sh
SHA="$(git rev-parse HEAD)"
TREE="$(git rev-parse 'HEAD^{tree}')"
LOG="qualification-${SHA:0:7}.log"
FAILED=0

# Node.js 22, as CI. A-1 on e17c252 ran on the Codespace default Node 24 because `nvm use 22` in an earlier terminal
# does not carry over. If this shell's node is not 22 and nvm is installed (it is in GitHub Codespaces), the whole run
# switches to Node 22 and starts again, and says so. If Node 22 cannot be selected, nothing runs.
if ! node_major_ok "$(node --version 2>/dev/null)"; then
  NVM_SH="${NVM_DIR:-$HOME/.nvm}/nvm.sh"
  if [ -z "${QUALIFY_NODE_SWITCHED:-}" ] && [ -s "$NVM_SH" ]; then
    echo "Node $(node --version 2>/dev/null || echo '(none)') is not Node ${QUALIFY_NODE_MAJOR} (CI). Switching this qualification run to Node ${QUALIFY_NODE_MAJOR} with nvm (apps/web/.nvmrc)."
    export QUALIFY_NODE_SWITCHED="from $(node --version 2>/dev/null || echo none) via nvm"
    # shellcheck disable=SC1090
    . "$NVM_SH"
    nvm use "$QUALIFY_NODE_MAJOR" >/dev/null 2>&1 || nvm install "$QUALIFY_NODE_MAJOR" || true
    exec bash "$SCRIPT" "$@"
  fi
  {
    echo "NORTHSTAR qualification NOT RUN for commit $SHA tree $TREE"
    echo "STOP: Node.js $(node --version 2>/dev/null || echo '(none)') is not Node ${QUALIFY_NODE_MAJOR}, which CI uses, and Node ${QUALIFY_NODE_MAJOR} could not be selected."
    echo "Fix: rebuild the container (Command Palette > Codespaces: Rebuild Container), or run"
    echo "     nvm install ${QUALIFY_NODE_MAJOR} && nvm use ${QUALIFY_NODE_MAJOR}"
    echo "     in the same terminal, then run this script again."
    echo "RESULT: NOT RUN (precondition failed) for commit $SHA tree $TREE"
  } | tee "$LOG"
  exit 2
fi

# As in GitHub Actions: Playwright starts its own fresh `vite preview` of this build and never reuses a running server
# (so a `npm run dev` left running in another terminal cannot answer for the build under test).
export CI=1
# The preview-identity journey checks that the build names exactly this commit (CI sets the same variable).
export NORTHSTAR_EXPECT_COMMIT="$SHA"
exec > >(tee "$LOG") 2>&1
echo "NORTHSTAR qualification"
echo "commit:  $SHA"
echo "tree:    $TREE"
# The application version (single source apps/web/package.json; docs/VERSIONING-POLICY.md), separate from the commit.
echo "app version: $(node -p "require('./package.json').version" 2>/dev/null || echo unknown)"
echo "branch:  $(git rev-parse --abbrev-ref HEAD)"
echo "node:    $(node --version)${QUALIFY_NODE_SWITCHED:+ (switched $QUALIFY_NODE_SWITCHED)}   npm (before the npm step): $(npm --version)   os: $(uname -sm)"
echo "codespace: ${CODESPACES:-no}"
echo "started: $(date -u +%FT%TZ)"
step() {
  local name="$1"; shift
  echo; echo "=== $name"; echo "\$ $*"
  "$@"; local code=$?
  if [ "$code" -eq 0 ]; then echo "=== PASS: $name"; else echo "=== FAIL: $name (exit $code)"; FAILED=1; fi
}
npm_as_ci() { [ "$(npm --version)" = "11.6.2" ] || npm install --global npm@11.6.2; echo "npm $(npm --version)"; [ "$(npm --version)" = "11.6.2" ]; }

node_22() { node_major_ok "$(node --version)" && node --version; }
precondition() {
  local name="$1"; shift
  echo; echo "=== Precondition: $name"
  if "$@"; then echo "=== PASS: $name"; else
    echo "=== FAIL: $name"; echo; echo "STOP: a precondition failed, so no qualification step was run."
    echo "RESULT: NOT RUN (precondition failed) for commit $SHA tree $TREE"; exit 2
  fi
}

# Preconditions that make the log valid evidence for exactly this commit and tree. Any failure stops the run.
precondition "Node.js ${QUALIFY_NODE_MAJOR}, as CI (actions/setup-node node-version 22)" node_22
precondition "Generated build and test outputs are ignored by Git" generated_outputs_ignored
precondition "Working tree is clean: no tracked change and no untracked file (the log must describe exactly $SHA)" clean_tree
if [ -n "${QUALIFY_PRECONDITIONS_ONLY:-}" ]; then
  echo; echo "RESULT: PRECONDITIONS PASSED, NO QUALIFICATION STEP RUN (QUALIFY_PRECONDITIONS_ONLY) for commit $SHA tree $TREE"; exit 0
fi
# CI steps, in order.
step "Update npm installer (CI: npm install --global npm@11.6.2)" npm_as_ci
step "Install dependencies from lockfile" npm ci --no-audit --no-fund
step "Typecheck (tsc -b)" npm run typecheck
step "Architecture, persistence-boundary and scope guard" npm run check:architecture
step "Application version consistency (docs/VERSIONING-POLICY.md)" npm run version:status
step "Qualification tooling self-test (Node gate, clean-tree check)" bash scripts/test-qualify-lib.sh
step "Production dependency audit" npm audit --omit=dev --audit-level=high
echo; echo "=== Development dependency advisories (report only, as in CI)"; npm audit 2>&1 | tail -n 30 || true
step "Domain tests (Vitest)" npm run test
step "Production build (tsc -b && vite build)" npm run build
step "Bundle budget" npm run check:bundle
step "Install ephemeral Playwright test runner" npm install --no-save --package-lock=false @playwright/test@1.56.1
# --with-deps installs Chromium's operating-system libraries too (apt, via sudo in a Codespace), exactly as CI does.
step "Install Chromium and its system dependencies" npx playwright install --with-deps chromium
step "Browser qualification (default build; only the CSP journey skips without a policy, as in CI)" npx playwright test
# Phase 5.0.5: the separate northstar-505 Worker (apps/worker) in the LOCAL Cloudflare runtime only (workerd, local D1).
# No Cloudflare account is used and nothing is deployed: `deploy --dry-run` bundles and validates without uploading.
step "Worker: install dependencies from lockfile" npm --prefix ../worker ci --no-audit --no-fund
step "Worker: typecheck" npm --prefix ../worker run typecheck
step "Worker: production dependency audit" npm --prefix ../worker audit --omit=dev --audit-level=high
D1_CHECK="$(mktemp -d)"
migrations_check() { (cd ../worker && npx wrangler d1 migrations apply DB --local --persist-to "$D1_CHECK" && npx wrangler d1 migrations list DB --local --persist-to "$D1_CHECK" | tee /dev/stderr | grep -q "No migrations to apply"); }
step "Worker: D1 migrations apply in order to an empty LOCAL database (never the deployed one)" migrations_check
step "Worker: bundle and validate the configuration (wrangler deploy --dry-run; nothing is uploaded)" npm --prefix ../worker run build
step "Worker: tests in the local Cloudflare runtime" npm --prefix ../worker test
step "Worker: browser journeys (the default build served by the Worker, local runtime)" npx playwright test -c playwright.worker.config.mjs
step "Build with the opt-in CSP" env NORTHSTAR_CSP=enforce npm run build
step "Browser qualification (CSP enforced)" npx playwright test
# Phase 5.0.2 (O-2): the owner authorized the saved-data upgrade (D-502-01, 2026-12-02), so the default and CSP builds
# above run the upgrade journeys (@o2). A verification build with the gate forced closed proves the protections of a
# build that may not upgrade (J59; stored data stays version 1).
step "Build the O-2 verification build (upgrade switched off)" env NORTHSTAR_O2_GATE=closed npm run build
step "Browser qualification (O-2 gate closed: a build that may not upgrade)" npx playwright test
step "Working tree is still clean after qualification" clean_tree
echo; echo "finished: $(date -u +%FT%TZ)"
echo "commit:  $SHA"
echo "tree:    $TREE"
echo "app version: $(node -p "require('./package.json').version" 2>/dev/null || echo unknown)"
if [ "$FAILED" -eq 0 ]; then echo "RESULT: ALL STEPS PASSED for commit $SHA tree $TREE"; else echo "RESULT: ONE OR MORE STEPS FAILED for commit $SHA tree $TREE"; fi
exit "$FAILED"
