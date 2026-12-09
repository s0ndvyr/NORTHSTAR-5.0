# Shared checks for qualify.sh, kept separate so scripts/test-qualify-lib.sh can test them. Source it; do not run it.

# The Node.js major version CI uses (actions/setup-node node-version 22). apps/web/.nvmrc names the same version.
QUALIFY_NODE_MAJOR=22

# Build and test outputs a qualification run is expected to create. Each must be ignored by Git, so the clean-tree
# check after the run does not trip on them. Everything else, tracked or untracked, still counts as a change.
QUALIFY_GENERATED_OUTPUTS=(
  "apps/web/tsconfig.tsbuildinfo"          # tsc -b (TypeScript >= 5.6 writes build info even with noEmit)
  "apps/web/dist/index.html"               # vite build
  "apps/web/audit-report.json"             # CI writes the audit report here
  "apps/web/test-results/.last-run.json"   # Playwright
  "apps/web/playwright-report/index.html"  # Playwright HTML reporter
  "apps/web/qualification-0000000.log"     # this script's own log
  "apps/web/node_modules/.package-lock.json"
  "apps/worker/node_modules/.package-lock.json"
  "apps/worker/.wrangler/local-qualification-8788.env" # Worker local qualification (test-only secrets), OAuth mode
  "apps/worker/.wrangler/local-qualification-8789.env" # the same, personal-token mode (5.0.5.4)
  "apps/worker/src/worker-configuration.d.ts"     # wrangler types
)

# True when the given `node --version` string has the required major version.
node_major_ok() { [[ "$1" =~ ^v${QUALIFY_NODE_MAJOR}\.[0-9]+\.[0-9]+$ ]]; }

# Lists every change Git can see in the whole repository (paths relative to its root): tracked modifications, staged
# changes, and every untracked file, including files inside new directories. Only ignored paths are excluded.
changed_paths() { git status --porcelain --untracked-files=all; }

# Passes only when nothing tracked is modified and nothing untracked (and not ignored) exists. Prints what it found.
clean_tree() {
  local list n
  list="$(changed_paths)"
  n="$(printf '%s' "$list" | grep -c . || true)"
  echo "changed paths: $n"
  [ "$n" -eq 0 ] || printf '%s\n' "$list" | head -n 40
  [ "$n" -eq 0 ]
}

# Passes when every expected generated output is ignored by Git (so it can never make the tree look dirty).
generated_outputs_ignored() {
  local missing=0 path root
  root="$(git rev-parse --show-toplevel)" || return 1
  # Paths are repository-relative, so check from the root whatever the current directory is (qualify.sh runs in apps/web).
  for path in "${QUALIFY_GENERATED_OUTPUTS[@]}"; do
    if git -C "$root" check-ignore -q --no-index "$path"; then echo "ignored: $path"; else echo "NOT IGNORED: $path"; missing=1; fi
  done
  [ "$missing" -eq 0 ]
}
