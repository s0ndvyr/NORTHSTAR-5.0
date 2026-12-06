#!/usr/bin/env bash
# Tests for qualify-lib.sh (A-1 remediation, 2026-11-29). Run: bash apps/web/scripts/test-qualify-lib.sh
# Uses a throwaway Git repository with the project's real .gitignore, so it shows exactly what the qualification's
# clean-tree check will and will not count. Needs only bash and git.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(git -C "$HERE" rev-parse --show-toplevel)"
# shellcheck source=qualify-lib.sh
. "$HERE/qualify-lib.sh"
T="$(mktemp -d "${TMPDIR:-/tmp}/ns-qualify-lib.XXXXXX")"; trap 'rm -rf "$T"' EXIT
PASS=0; FAIL=0
ok() { echo "PASS  $1"; PASS=$((PASS + 1)); }
no() { echo "FAIL  $1"; FAIL=$((FAIL + 1)); }
expect_true() { local name="$1"; shift; if "$@" >/dev/null 2>&1; then ok "$name"; else no "$name"; fi; }
expect_false() { local name="$1"; shift; if "$@" >/dev/null 2>&1; then no "$name"; else ok "$name"; fi; }

# Node version gate: exactly major 22, as CI. A-1 on e17c252 ran on v24.22.2.
expect_true  "node v22.23.4 accepted" node_major_ok v22.23.4
expect_true  "node v22.0.0 accepted" node_major_ok v22.0.0
expect_false "node v24.22.2 rejected (the A-1 case)" node_major_ok v24.22.2
expect_false "node v20.19.0 rejected" node_major_ok v20.19.0
expect_false "node v220.1.0 rejected" node_major_ok v220.1.0
expect_false "empty version rejected" node_major_ok ""
[ "$(tr -d '[:space:]' < "$REPO/apps/web/.nvmrc")" = "$QUALIFY_NODE_MAJOR" ] && ok ".nvmrc names Node $QUALIFY_NODE_MAJOR" || no ".nvmrc names Node $QUALIFY_NODE_MAJOR"
grep -Eq "node-version: ['\"]?${QUALIFY_NODE_MAJOR}['\"]?" "$REPO/.github/workflows/northstar-web-qualification.yml" && ok "CI uses Node $QUALIFY_NODE_MAJOR" || no "CI uses Node $QUALIFY_NODE_MAJOR"

# A throwaway repository with the real ignore rules and a committed source file.
cd "$T" && git init -q -b main . && cp "$REPO/.gitignore" .gitignore
# 5.0.5: the Worker package keeps its own ignore rules (apps/worker/.gitignore), as in the real repository.
mkdir -p apps/worker && cp "$REPO/apps/worker/.gitignore" apps/worker/.gitignore
mkdir -p apps/web/src && echo "export const a = 1;" > apps/web/src/a.ts
git add -A && git -c user.name=t -c user.email=t@t commit -qm base
expect_true "fresh checkout is clean" clean_tree
expect_true "every expected generated output is ignored" generated_outputs_ignored

# Everything a qualification run generates must not count as a change (the A-1 failure was tsconfig.tsbuildinfo).
mkdir -p apps/web/dist/assets apps/web/test-results apps/web/playwright-report apps/web/node_modules/x apps/web/e2e/offline-qualification/dist
for f in apps/web/tsconfig.tsbuildinfo apps/web/dist/index.html apps/web/dist/assets/index-abc.js apps/web/audit-report.json \
         apps/web/test-results/.last-run.json apps/web/playwright-report/index.html apps/web/qualification-e17c252.log \
         apps/web/node_modules/x/index.js apps/web/e2e/offline-qualification/dist/index.html; do echo generated > "$f"; done
expect_true "generated outputs leave the tree clean (tsbuildinfo, dist, audit, Playwright, log, node_modules)" clean_tree

# Real changes are still detected.
echo "export const b = 2;" > apps/web/src/new-file.ts
expect_false "an untracked source file is detected" clean_tree
rm apps/web/src/new-file.ts
mkdir -p apps/web/src/new-dir && echo x > apps/web/src/new-dir/inner.ts
expect_false "an untracked file inside a new directory is detected" clean_tree
rm -r apps/web/src/new-dir
echo "export const a = 2;" > apps/web/src/a.ts
expect_false "a modified tracked file is detected" clean_tree
git checkout -q -- apps/web/src/a.ts
git rm -q --cached apps/web/src/a.ts
expect_false "a staged deletion is detected" clean_tree
git reset -q && expect_true "restored tree is clean again" clean_tree
echo x > apps/web/notes.tsbuildinfo.txt
expect_false "a file that only resembles a generated name is detected" clean_tree
rm apps/web/notes.tsbuildinfo.txt
echo x > apps/web/src/stray.tsbuildinfo
expect_false "a .tsbuildinfo outside apps/web root is still detected" clean_tree
rm apps/web/src/stray.tsbuildinfo

# Negative control: without the tsbuildinfo rule (the e17c252 .gitignore), the A-1 failure reappears.
grep -v 'tsbuildinfo' "$REPO/.gitignore" > .gitignore && git -c user.name=t -c user.email=t@t commit -qam old-ignore
expect_false "negative control: old .gitignore counts tsconfig.tsbuildinfo as a change" clean_tree
expect_false "negative control: old .gitignore fails the generated-outputs precondition" generated_outputs_ignored

# qualify.sh's Node gate and preconditions, end to end, with fake node/npm/nvm (QUALIFY_PRECONDITIONS_ONLY stops after
# the preconditions, so nothing is installed or downloaded). The clone carries this working copy's qualify files.
cd "$T" && git clone -q "$REPO" clone 2>/dev/null
for f in apps/web/scripts/qualify.sh apps/web/scripts/qualify-lib.sh apps/web/.nvmrc .gitignore; do cp "$REPO/$f" "clone/$f"; done
git -C clone add -A && git -C clone -c user.name=t -c user.email=t@t commit -qm overlay --allow-empty
mkbin() { mkdir -p "$1"; printf '#!/bin/sh\necho %s\n' "$2" > "$1/node"; printf '#!/bin/sh\necho 10.9.0\n' > "$1/npm"; chmod +x "$1/node" "$1/npm"; }
mkbin "$T/v24" v24.22.2; mkbin "$T/v22" v22.23.4
mkdir -p "$T/nvm-ok" "$T/nvm-broken"
printf 'nvm() { case "$1" in use|install) PATH="%s:$PATH"; export PATH;; esac; }\n' "$T/v22" > "$T/nvm-ok/nvm.sh"
printf 'nvm() { return 3; }\n' > "$T/nvm-broken/nvm.sh"
BASEPATH="/usr/bin:/bin"
qrun() { (cd "$T/clone" && env -i HOME="$T" PATH="$1:$BASEPATH" ${2:+NVM_DIR=$2} QUALIFY_PRECONDITIONS_ONLY=1 bash apps/web/scripts/qualify.sh > "$T/qout" 2>&1; echo $? > "$T/qcode"); }
qhas() { grep -qF -- "$1" "$T/qout"; }
qcode() { cat "$T/qcode"; }

qrun "$T/v24" "$T/nvm-ok"
[ "$(qcode)" = 0 ] && qhas "Switching this qualification run to Node 22 with nvm" && qhas "node:    v22.23.4 (switched from v24.22.2 via nvm)" && qhas "PRECONDITIONS PASSED" \
  && ok "qualify.sh on Node 24 with nvm switches the whole run to Node 22 and says so" || { no "qualify.sh on Node 24 with nvm switches to Node 22"; cat "$T/qout"; }
qrun "$T/v24" ""
[ "$(qcode)" = 2 ] && qhas "STOP: Node.js v24.22.2 is not Node 22" && qhas "RESULT: NOT RUN (precondition failed)" && ! qhas "=== Install dependencies" \
  && ok "qualify.sh on Node 24 without nvm stops before any step, with the fix" || { no "qualify.sh on Node 24 without nvm stops"; cat "$T/qout"; }
qrun "$T/v24" "$T/nvm-broken"
[ "$(qcode)" = 2 ] && qhas "RESULT: NOT RUN (precondition failed)" && [ "$(grep -c 'Switching this qualification run' "$T/qout")" = 1 ] \
  && ok "qualify.sh stops (once, no loop) when nvm cannot provide Node 22" || { no "qualify.sh stops when nvm cannot provide Node 22"; cat "$T/qout"; }
[ -f "$T/clone/apps/web/qualification-$(git -C "$T/clone" rev-parse --short=7 HEAD).log" ] && grep -q "NOT RUN" "$T/clone/apps/web/qualification-$(git -C "$T/clone" rev-parse --short=7 HEAD).log" \
  && ok "a stopped run still writes its log, naming the commit" || no "a stopped run still writes its log"
echo generated > "$T/clone/apps/web/tsconfig.tsbuildinfo"
qrun "$T/v22" ""
[ "$(qcode)" = 0 ] && qhas "=== PASS: Working tree is clean" && qhas "commit:  $(git -C "$T/clone" rev-parse HEAD)" && qhas "tree:    $(git -C "$T/clone" rev-parse 'HEAD^{tree}')" \
  && ok "qualify.sh on Node 22 with only generated tsconfig.tsbuildinfo passes the preconditions and names commit and tree" || { no "qualify.sh with tsbuildinfo"; cat "$T/qout"; }
echo "export const z = 1;" > "$T/clone/apps/web/src/untracked-change.ts"
qrun "$T/v22" ""
[ "$(qcode)" = 2 ] && qhas "?? apps/web/src/untracked-change.ts" && qhas "RESULT: NOT RUN (precondition failed)" \
  && ok "qualify.sh stops on a real untracked source file and names it" || { no "qualify.sh stops on an untracked source file"; cat "$T/qout"; }
rm "$T/clone/apps/web/src/untracked-change.ts"

echo "RESULT: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
