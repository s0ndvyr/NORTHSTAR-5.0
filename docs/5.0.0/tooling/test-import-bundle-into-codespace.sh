#!/usr/bin/env bash
# Scenario tests for import-bundle-into-codespace.sh. Run from anywhere inside a checkout that has the branch:
#   bash docs/5.0.0/tooling/test-import-bundle-into-codespace.sh
# Builds a real bundle of the branch tip, stands up local bare repositories as stand-ins for GitHub, and checks every
# remote state (unreachable, no origin, absent, behind, same, diverged) and the local refusals. Each case also checks
# that the stand-in remote is byte-for-byte unchanged (the script is read-only toward GitHub) and, for STOP cases, that
# the local development branch was not created or moved. Uses only temporary directories; never touches a network.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(git -C "$HERE" rev-parse --show-toplevel)"
BRANCH="${TEST_BRANCH:-northstar-5.0.0-development}"
TIP="$(git -C "$REPO" rev-parse --verify "refs/heads/$BRANCH^{commit}")" || { echo "branch $BRANCH not found"; exit 2; }
TREE="$(git -C "$REPO" rev-parse "$TIP^{tree}")"
P1="$(git -C "$REPO" rev-parse "$TIP~1")"; P2="$(git -C "$REPO" rev-parse "$TIP~2")"
T="$(mktemp -d "${TMPDIR:-/tmp}/ns-import-test.XXXXXX")"; trap 'rm -rf "$T"' EXIT
G=(git -c user.name=test -c user.email=test@example.invalid -c init.defaultBranch=main -c advice.detachedHead=false)
PASS=0; FAIL=0

# The handoff folder, exactly as the ZIP lays it out.
mkdir -p "$T/handoff"
cp "$HERE/import-bundle-into-codespace.sh" "$T/handoff/"
"${G[@]}" -C "$REPO" bundle create -q "$T/handoff/b.bundle" "refs/heads/$BRANCH"
write_ids() { printf 'BRANCH=%s\nEXPECT_COMMIT=%s\nEXPECT_TREE=%s\nBUNDLE=b.bundle\n' "$BRANCH" "$TIP" "${1:-$TREE}" > "$T/handoff/HANDOFF-IDS.env"; }
write_ids

# Seed: what a fresh Codespace clone already has (main at TIP~2).
"${G[@]}" init -q --bare "$T/seed.git"
"${G[@]}" -C "$REPO" push -q "$T/seed.git" "$P2:refs/heads/main" 2>/dev/null
# A diverged commit: TIP~1 plus one commit that is not in the handoff.
"${G[@]}" clone -q "$T/seed.git" "$T/div" 2>/dev/null
"${G[@]}" -C "$T/div" fetch -q "$T/handoff/b.bundle" "refs/heads/$BRANCH:refs/heads/tmp"
"${G[@]}" -C "$T/div" checkout -q --detach "$P1"
echo "not in the handoff" > "$T/div/DIVERGED.txt"; "${G[@]}" -C "$T/div" add DIVERGED.txt; "${G[@]}" -C "$T/div" commit -q -m diverge
DIV="$("${G[@]}" -C "$T/div" rev-parse HEAD)"

remote_with() { # name, branch commit ("" = no such branch); main always at TIP~2
  local r="$T/$1.git"; "${G[@]}" init -q --bare "$r"
  "${G[@]}" -C "$T/div" push -q "$r" "$P2:refs/heads/main" 2>/dev/null
  if [ -n "$2" ]; then "${G[@]}" -C "$T/div" push -q "$r" "$2:refs/heads/$BRANCH" 2>/dev/null; fi
  echo "$r"
}
snapshot() { [ -d "$1" ] && (cd "$1" && git for-each-ref --format='%(refname) %(objectname)' && find . -type f | LC_ALL=C sort | xargs sha1sum) | sha1sum; }

# case NAME REMOTE_DIR_OR_URL EXPECTED_EXIT EXPECTED_TEXT EXPECTED_HEAD_BRANCH SETUP...
run_case() {
  local name="$1" origin="$2" want_code="$3" want_text="$4" want_branch="$5"; shift 5
  local ws="$T/ws-$name"
  "${G[@]}" clone -q "$T/seed.git" "$ws" 2>/dev/null
  if [ "$origin" = "-" ]; then "${G[@]}" -C "$ws" remote remove origin; else "${G[@]}" -C "$ws" remote set-url origin "$origin"; fi
  (cd "$ws" && eval "$*") >/dev/null 2>&1
  local before_remote before_branch; before_remote="$(snapshot "$origin" 2>/dev/null)"
  before_branch="$(git -C "$ws" rev-parse -q --verify "refs/heads/$BRANCH" 2>/dev/null || echo none)"
  local out code; out="$(cd "$T" && bash "$T/handoff/import-bundle-into-codespace.sh" "$ws" 2>&1)"; code=$?
  local after_remote after_branch head_branch; after_remote="$(snapshot "$origin" 2>/dev/null)"
  after_branch="$(git -C "$ws" rev-parse -q --verify "refs/heads/$BRANCH" 2>/dev/null || echo none)"
  head_branch="$(git -C "$ws" rev-parse --abbrev-ref HEAD)"
  local problems=()
  [ "$code" = "$want_code" ] || problems+=("exit $code, expected $want_code")
  grep -qF -- "$want_text" <<<"$out" || problems+=("output lacks: $want_text")
  [ "$before_remote" = "$after_remote" ] || problems+=("REMOTE WAS MODIFIED")
  grep -qF "(forced update)" <<<"$out" && problems+=("forced ref update reported")
  if [ "$want_code" != 0 ]; then
    [ "$before_branch" = "$after_branch" ] || problems+=("local $BRANCH changed on a STOP ($before_branch -> $after_branch)")
    grep -qF "Nothing was changed after this point" <<<"$out" || problems+=("STOP message missing")
  else
    [ "$head_branch" = "$want_branch" ] || problems+=("HEAD on $head_branch, expected $want_branch")
    [ "$(git -C "$ws" rev-parse HEAD)" = "$TIP" ] || problems+=("HEAD is not the handoff commit")
    [ "$(git -C "$ws" rev-parse 'HEAD^{tree}')" = "$TREE" ] || problems+=("tree is not the handoff tree")
    [ -z "$(git -C "$ws" status --porcelain)" ] || problems+=("working tree not clean")
  fi
  if [ "${#problems[@]}" -eq 0 ]; then echo "PASS  $name"; PASS=$((PASS + 1))
  else echo "FAIL  $name: ${problems[*]}"; printf '%s\n' "$out" | sed 's/^/      | /' | tail -n 12; FAIL=$((FAIL + 1)); fi
}

R_ABSENT="$(remote_with absent "")"; R_BEHIND="$(remote_with behind "$P1")"; R_SAME="$(remote_with same "$TIP")"; R_DIV="$(remote_with diverged "$DIV")"
SAFE="$BRANCH-import-${TIP:0:7}"

# Remote-query failures: fail closed, never "absent".
run_case unreachable-remote "$T/does-not-exist.git" 1 "could not query GitHub for $BRANCH" "-" true
run_case unreachable-url "file://$T/also-missing.git" 1 "An unreachable GitHub is not treated as a missing branch" "-" true
run_case no-origin - 1 "no remote named origin" "-" true
# Genuine remote states.
run_case absent "$R_ABSENT" 0 "GitHub does not have $BRANCH yet" "$BRANCH" true
run_case behind "$R_BEHIND" 0 "is an ancestor of the handoff" "$BRANCH" true
run_case same "$R_SAME" 0 "already equals the handoff" "$BRANCH" true
run_case diverged "$R_DIV" 0 "Diverged: do not push" "$SAFE" true
# GitHub answers the query but the follow-up fetch of its (unknown, diverged) commit fails: fail closed, not "diverged".
cat > "$T/flaky-upload-pack.sh" <<FLAKY
#!/usr/bin/env bash
n=\$(( \$(cat "$T/flaky.count" 2>/dev/null || echo 0) + 1 )); echo "\$n" > "$T/flaky.count"
[ "\$n" -le 1 ] || { echo "simulated network failure" >&2; exit 1; }
exec git-upload-pack "\$@"
FLAKY
chmod +x "$T/flaky-upload-pack.sh"
run_case fetch-fails-after-query "$R_DIV" 1 "could not fetch GitHub's $BRANCH" "-" "git config remote.origin.uploadpack '$T/flaky-upload-pack.sh'; rm -f '$T/flaky.count'"
# Local refusals and the fast-forward path.
run_case dirty-tree "$R_BEHIND" 1 "uncommitted changes" "-" "echo x > junk.txt"
run_case local-fast-forward "$R_BEHIND" 0 "Fast-forwarded local $BRANCH" "$BRANCH" "git fetch -q '$T/handoff/b.bundle' refs/heads/$BRANCH:refs/heads/tmp && git branch -q $BRANCH $P2 && git branch -q -D tmp"
run_case local-ahead "$R_BEHIND" 1 "has commits that are not in the handoff" "-" "git fetch -q '$R_DIV' $BRANCH:refs/heads/$BRANCH"
run_case diverged-safe-branch-taken "$R_DIV" 1 "already exists at another commit" "-" "git branch -q $SAFE main"
write_ids 0000000000000000000000000000000000000000
run_case wrong-tree "$R_BEHIND" 1 "is not the expected 0000000000000000000000000000000000000000" "-" true
write_ids

echo "RESULT: $PASS passed, $FAIL failed (branch $BRANCH at ${TIP:0:7})"
[ "$FAIL" -eq 0 ]
