#!/usr/bin/env bash
# Safely import the NORTHSTAR 5.0.0 handoff bundle into an existing clone (a GitHub Codespace of NORTHSTAR-2.0).
#
#   bash import-bundle-into-codespace.sh [REPO_DIR]
#
# Reads HANDOFF-IDS.env from the same folder as this script (it names the bundle, the branch, and the expected
# commit and tree). It is read-only toward GitHub: it never pushes and never changes the remote. Locally it never
# force-updates a branch, never discards local changes, and only creates or fast-forwards the 5.0.0 development branch
# (or a separate "-import-<sha7>" branch when the remote has diverged). It stops, changing nothing further, when GitHub
# cannot be queried: an unreachable remote is never treated as a missing branch.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
[ -f "$HERE/HANDOFF-IDS.env" ] || { echo "STOP: HANDOFF-IDS.env is not next to this script ($HERE)."; exit 2; }
# shellcheck disable=SC1091
. "$HERE/HANDOFF-IDS.env"   # BRANCH, EXPECT_COMMIT, EXPECT_TREE, BUNDLE
REPO="${1:-${CODESPACE_VSCODE_FOLDER:-/workspaces/NORTHSTAR-2.0}}"
BUNDLE_PATH="$HERE/$BUNDLE"
IMPORT_REF="refs/northstar-import/$BRANCH"
say() { printf '\n== %s\n' "$*"; }
stop() { printf '\nSTOP: %s\nNothing was changed after this point.\n' "$*"; exit 1; }

say "1/7 Checking the repository folder: $REPO"
cd "$REPO" 2>/dev/null || stop "folder $REPO not found. Pass the repository folder as the first argument."
git rev-parse --git-dir >/dev/null 2>&1 || stop "$REPO is not a Git repository."
[ -z "$(git status --porcelain)" ] || { git status --short | head -n 20; stop "the working tree has uncommitted changes. Commit or stash them first (see the guide, Troubleshooting)."; }

say "2/7 Verifying the bundle file: $BUNDLE_PATH"
[ -f "$BUNDLE_PATH" ] || stop "bundle not found at $BUNDLE_PATH."
git bundle verify "$BUNDLE_PATH" || stop "the bundle failed verification (damaged upload, or it needs commits this clone lacks)."

say "3/7 Importing into a separate, safe reference ($IMPORT_REF); no branch is touched yet"
git fetch --no-tags "$BUNDLE_PATH" "+refs/heads/$BRANCH:$IMPORT_REF"
GOT_COMMIT="$(git rev-parse "$IMPORT_REF")"
GOT_TREE="$(git rev-parse "$IMPORT_REF^{tree}")"
echo "bundle commit: $GOT_COMMIT"; echo "bundle tree:   $GOT_TREE"
[ "$GOT_COMMIT" = "$EXPECT_COMMIT" ] || stop "bundle commit $GOT_COMMIT is not the expected $EXPECT_COMMIT."
[ "$GOT_TREE" = "$EXPECT_TREE" ] || stop "bundle tree $GOT_TREE is not the expected $EXPECT_TREE."
echo "OK: commit and tree match the handoff."

say "4/7 Checking what GitHub has for $BRANCH (read-only)"
# Fail closed: the branch is classified as absent only when GitHub actually answered and listed no such branch.
# An unreachable remote, a missing "origin", or a failed sign-in stops the import instead.
git remote get-url origin >/dev/null 2>&1 || stop "this repository has no remote named origin, so GitHub's branch cannot be checked."
set +e
REMOTE_LINE="$(git ls-remote --heads origin "refs/heads/$BRANCH" 2>&1)"; LS_CODE=$?
set -e
if [ "$LS_CODE" -ne 0 ]; then
  printf '%s\n' "$REMOTE_LINE" | tail -n 5
  stop "could not query GitHub for $BRANCH (git ls-remote exit $LS_CODE). GitHub may be unreachable or the sign-in may have expired. An unreachable GitHub is not treated as a missing branch. Check the connection and run the import again."
fi
REMOTE_SHA="$(printf '%s\n' "$REMOTE_LINE" | awk -v ref="refs/heads/$BRANCH" '$2 == ref {print $1}')"
case "$REMOTE_SHA" in
  "") ;;
  *[!0-9a-f]*) stop "GitHub returned an unexpected answer for $BRANCH: $REMOTE_LINE" ;;
  *) [ "${#REMOTE_SHA}" -eq 40 ] || stop "GitHub returned an unexpected answer for $BRANCH: $REMOTE_LINE" ;;
esac
REMOTE_STATE="absent"
if [ -n "$REMOTE_SHA" ]; then
  if [ "$REMOTE_SHA" = "$EXPECT_COMMIT" ]; then REMOTE_STATE="same"
  else
    # The remote commit must be present locally before ancestry can be decided; a failed fetch stops the import.
    git cat-file -e "$REMOTE_SHA^{commit}" 2>/dev/null \
      || git fetch --no-tags origin "+refs/heads/$BRANCH:refs/remotes/origin/$BRANCH" \
      || stop "could not fetch GitHub's $BRANCH ($REMOTE_SHA), so it cannot be compared with the handoff. Check the connection and run the import again."
    git cat-file -e "$REMOTE_SHA^{commit}" 2>/dev/null || stop "GitHub's $BRANCH moved while it was being fetched. Run the import again."
    set +e; git merge-base --is-ancestor "$REMOTE_SHA" "$EXPECT_COMMIT"; ANC=$?; set -e
    case "$ANC" in
      0) REMOTE_STATE="behind" ;;
      1) REMOTE_STATE="diverged" ;;
      *) stop "could not compare GitHub's $BRANCH with the handoff (git merge-base exit $ANC)." ;;
    esac
  fi
fi
echo "GitHub branch: ${REMOTE_SHA:-<does not exist>} ($REMOTE_STATE)"

if [ "$REMOTE_STATE" = "diverged" ]; then
  SAFE="$BRANCH-import-${EXPECT_COMMIT:0:7}"
  say "5/7 GitHub's $BRANCH has commits the handoff does not contain. Not overwriting it."
  if git show-ref --verify --quiet "refs/heads/$SAFE"; then
    [ "$(git rev-parse "refs/heads/$SAFE")" = "$EXPECT_COMMIT" ] || stop "local branch $SAFE already exists at another commit. It was left as it is."
  else
    git branch "$SAFE" "$IMPORT_REF"
  fi
  git checkout -q "$SAFE"
  echo "Checked out the handoff on a separate local branch: $SAFE"
  echo "Do NOT push it over $BRANCH. Send the owner-side note in the guide (Case C) and wait for instructions."
else
  say "5/7 Putting the handoff on local branch $BRANCH"
  if git show-ref --verify --quiet "refs/heads/$BRANCH"; then
    LOCAL_SHA="$(git rev-parse "refs/heads/$BRANCH")"
    if [ "$LOCAL_SHA" = "$EXPECT_COMMIT" ]; then echo "Local $BRANCH is already at the handoff commit."
    elif git merge-base --is-ancestor "$LOCAL_SHA" "$EXPECT_COMMIT"; then
      git checkout -q "$BRANCH"; git merge --ff-only -q "$IMPORT_REF"; echo "Fast-forwarded local $BRANCH from ${LOCAL_SHA:0:7}."
    else
      stop "local branch $BRANCH has commits that are not in the handoff (${LOCAL_SHA:0:7}). It was left as it is; see the guide, Troubleshooting."
    fi
  else
    git branch "$BRANCH" "$IMPORT_REF"; echo "Created local $BRANCH."
  fi
  git checkout -q "$BRANCH"
  if [ "$REMOTE_STATE" != "absent" ]; then git branch -q --set-upstream-to="origin/$BRANCH" "$BRANCH" 2>/dev/null || true; fi
fi

say "6/7 Verifying the checked-out result"
HEAD_COMMIT="$(git rev-parse HEAD)"; HEAD_TREE="$(git rev-parse 'HEAD^{tree}')"
echo "branch: $(git rev-parse --abbrev-ref HEAD)"; echo "commit: $HEAD_COMMIT"; echo "tree:   $HEAD_TREE"
[ "$HEAD_COMMIT" = "$EXPECT_COMMIT" ] && [ "$HEAD_TREE" = "$EXPECT_TREE" ] || stop "HEAD does not match the handoff."
[ -z "$(git status --porcelain)" ] || stop "the working tree is not clean after checkout."

say "7/7 Done. Nothing was pushed."
case "$REMOTE_STATE" in
  absent)   echo "GitHub does not have $BRANCH yet. When YOU decide to publish it: git push -u origin $BRANCH";;
  behind)   echo "GitHub's $BRANCH is an ancestor of the handoff. When YOU decide to publish: git push origin $BRANCH (a fast-forward; never use --force)";;
  same)     echo "GitHub's $BRANCH already equals the handoff. No push is needed.";;
  diverged) echo "Diverged: do not push. See Case C in the guide.";;
esac
echo "Next: the dev container check (guide section 4), then npm run dev (guide section 5)."
