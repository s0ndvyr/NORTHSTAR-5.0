# NORTHSTAR 5.0.0 — GitHub Codespaces Setup from an iPad

**Date:** 2026-11-28 · **For:** the owner, using Safari on an iPad · **Needs:** your GitHub account (with access to `s0ndvyr/NORTHSTAR-2.0`), the handoff ZIP saved in the Files app, about 20 minutes the first time.

This guide takes you from the handoff ZIP to:
- the real NORTHSTAR 5.0 app running in your browser;
- the mandatory qualification (A-1) run on the exact handoff commit.

Every command is meant to be copied and pasted as written. Nothing here pushes to GitHub, deploys anything or changes the 4.4 site. Pushing is a separate step (§9), and only you decide whether to do it.

**The handoff identifiers** (branch, commit and tree) are in `HANDOFF-IDS.env` and `COMMIT-AND-TREE.txt` at the top of the ZIP. The import script checks them for you.

## 1. Open GitHub Codespaces

1. In Safari, go to `https://github.com/s0ndvyr/NORTHSTAR-2.0`.
2. Tap the green **Code** button, then the **Codespaces** tab.
3. **If you already have a codespace for this repository**, tap its name to open it, then go to §2. You can also find it at `https://github.com/codespaces`.
4. **Otherwise**, tap **⋯** (next to "+"), then **New with options**:
   - **Branch:** choose `northstar-5.0.0-development` if it is listed; otherwise leave the default branch. Either is fine, because the import in §3 brings in the handoff branch.
   - **Dev container configuration:** leave the default.
   - **Machine type:** 4-core is recommended (qualification runs two production builds and two browser suites); 2-core also works, just more slowly.
   - Tap **Create codespace**.
5. The editor opens in the Safari tab after a minute or two. If Safari offers to open an app, stay in the browser.

**iPad tips:**
- Landscape orientation gives the editor more room.
- A hardware keyboard helps but is not required: every step below can be done with taps.
- The **☰** menu (top-left) has **Terminal**, **View** and **File**.
- The **Ports** panel is a tab next to **Terminal** at the bottom.

## 2. Upload the handoff ZIP (one file)

1. Open the **Explorer** (the top icon in the left bar).
2. Long-press the empty space below the file list (or tap **⋯** at the top of the Explorer), then choose **Upload…**.
3. Tap **Browse**, pick the ZIP from the Files app (`NORTHSTAR-5.0.0-handoff-<sha7>.zip`) and confirm. It appears in the file list, inside the repository folder.
4. Open a terminal with **☰ → Terminal → New Terminal**, then move the ZIP out of the repository and unpack it:

```bash
mkdir -p /workspaces/northstar-import
mv /workspaces/NORTHSTAR-2.0/NORTHSTAR-5.0.0-handoff-*.zip /workspaces/northstar-import/
cd /workspaces/northstar-import
python3 -m zipfile -e NORTHSTAR-5.0.0-handoff-*.zip .
ls NORTHSTAR-5.0.0-handoff
```

You should see:
- `northstar-5.0.0-development-full.bundle`
- `HANDOFF-IDS.env`
- `import-bundle-into-codespace.sh`

**Why move it:** a file left inside the repository makes the working tree "dirty", and both the import and the qualification refuse to run on a dirty tree.

## 3. Import the handoff into the repository (safe; nothing is pushed)

```bash
bash /workspaces/northstar-import/NORTHSTAR-5.0.0-handoff/import-bundle-into-codespace.sh
```

The script runs seven steps and prints each one. It does the following:
1. Refuses to start if the repository has uncommitted changes.
2. Runs `git bundle verify`. The bundle is **self-contained**: it carries the complete history of the branch and needs no other commits.
3. Imports the branch into a separate reference (`refs/northstar-import/...`), not into any branch.
4. Checks that the commit and tree are exactly the ones in `HANDOFF-IDS.env`.
5. Looks up, read-only, what GitHub has for `northstar-5.0.0-development`. **If GitHub cannot be reached or does not answer, the import stops.** It never guesses that the branch is missing.
6. Puts the handoff on your local branch, but only by creating it or fast-forwarding it.
7. Never force-updates anything, and never pushes.

**How the last lines read:**

| What it prints | Case | What it means |
|---|---|---|
| `GitHub does not have northstar-5.0.0-development yet` | **A** | The branch exists only in this codespace. Fine for everything in this guide |
| `GitHub's ... is an ancestor of the handoff` | **B** | GitHub has an older version of the branch (for example `71dced0`). Your local branch is the newer handoff. Fine |
| `GitHub's ... already equals the handoff` | — | Already published. Fine |
| `has commits the handoff does not contain` | **C** | Someone pushed other work to that branch after the handoff was made. The script leaves GitHub's branch alone and puts the handoff on a separate local branch, `northstar-5.0.0-development-import-<sha7>`. You can still run and qualify it. **Do not push it over the GitHub branch;** report Case C so the two histories can be reconciled |
| `STOP: could not query GitHub ...` or `STOP: could not fetch GitHub's ...` | — | GitHub could not be reached, or the sign-in expired. Nothing was changed after that point. Check the connection (open `https://github.com` in another Safari tab), then run the same import command again |
| `STOP: ...` (anything else) | — | Nothing was changed after that point. See Troubleshooting |

**Optional manual check** (the script already did this):

```bash
cd /workspaces/NORTHSTAR-2.0
git rev-parse --abbrev-ref HEAD; git rev-parse HEAD; git rev-parse 'HEAD^{tree}'; git status --short | wc -l
```

The three values must match `COMMIT-AND-TREE.txt`, and the last number must be `0`.

## 4. Use the NORTHSTAR development container (Node 22)

The handoff adds `.devcontainer/devcontainer.json`, which matches CI: Node 22, ports 5173 and 4173 forwarded, and `npm ci` run automatically. If you created the codespace from a branch that did not yet have this file, apply it now:
1. Open the Command Palette: **☰ → View → Command Palette…**
2. Type **Rebuild**, then choose **Codespaces: Rebuild Container**, then **Rebuild**.
3. Wait for the codespace to reload (a few minutes).

Your repository, the imported branch and `/workspaces/northstar-import` are all kept, because everything under `/workspaces` survives a rebuild.

Then check Node and install the dependencies:

```bash
cd /workspaces/NORTHSTAR-2.0/apps/web
node --version
npm ci
```

- `node --version` must print `v22.something`. If it does not and a rebuild is not possible, run `nvm install 22 && nvm use 22`.
- `npm ci` must finish without errors (it may already have run on its own after the rebuild; running it again is harmless).

## 5. Run the real app

In a terminal (keep this one for the server):

```bash
cd /workspaces/NORTHSTAR-2.0/apps/web
npm run dev -- --host 0.0.0.0
```

1. Vite prints `Local: http://localhost:5173/`. The port is fixed at **5173**: if 5173 is busy, Vite stops with an error instead of silently using another port.
2. A notification says the application on port 5173 is available. Tap **Open in Browser**. Or open the **Ports** tab, find **5173 — NORTHSTAR 5.0 dev server**, and tap the globe icon (**Open in Browser**).
3. A new Safari tab opens at `https://<your-codespace-name>-5173.app.github.dev/`. Because the port is **Private** (the default), GitHub may ask you to confirm that you are signed in. Keep the port Private: only your GitHub account can open it.
4. Check that it is the right build: the top bar shows `PREVIEW · 5.0.0 · <sha7>`, matching the first 7 characters of the commit. **Settings → About this build** shows the full commit, the branch, and "Development preview — not production".

This is the real NORTHSTAR 5.0 React application, served live from the source in the codespace. What to look at is in `LIVE-DEVELOPMENT-PREVIEW-GUIDE.md`.

**To see the production build** (with the service worker and offline support), stop the dev server first (see §6), then run:

```bash
cd /workspaces/NORTHSTAR-2.0/apps/web
npm run build && npm run preview -- --host 0.0.0.0
```

Then open port **4173** the same way. Stop this preview server before running qualification (§7): qualification uses port 4173 for its own fresh server.

## 6. Get back to the editor and terminal

- **Switch tabs:** the app and the editor are separate Safari tabs. Use the tab bar, or the tab overview (the two-squares icon), to switch. The codespace keeps running while you look at the app.
- **Stop a server without Ctrl+C:** in the Terminal panel, tap the **trash-can icon** (Kill Terminal) for the terminal running the server. With a hardware keyboard, Ctrl+C also works.
- **Run commands while a server is running:** tap **+** in the Terminal panel to open a second terminal.
- **After a new commit,** restart `npm run dev`, so the preview label shows the new commit. The commit is read when the server starts. The label says `+ LOCAL CHANGES` if files were edited but not committed.

## 7. Run the mandatory qualification (A-1)

1. Stop any `npm run dev` or `npm run preview` server (trash-can icon).
2. In a terminal:

```bash
cd /workspaces/NORTHSTAR-2.0
bash apps/web/scripts/qualify.sh
```

**Node 22 is handled for you.** You do not need to run `nvm use` first: a version selected in another terminal does not carry over, which is why A-1 run 1 ran on Node 24. If the terminal's Node is not 22, the script switches the whole run to Node 22 with nvm and prints `Switching this qualification run to Node 22`. The log's `node:` line then reads `v22.x (switched from v24.x via nvm)`. If Node 22 cannot be selected, it stops before running anything and prints the fix. To make Node 22 the codespace default, use **Rebuild Container** (§4).

**First, three preconditions.** If any fails, the run stops immediately with `RESULT: NOT RUN (precondition failed)`:
1. Node 22;
2. generated build and test files are ignored by Git;
3. the working tree is clean: no changed and no untracked files.

**Then the CI steps** (the same commands, in the same order, as the GitHub Actions workflow `northstar-web-qualification.yml`):
1. npm 11.6.2 (as in CI);
2. `npm ci`;
3. `tsc -b`;
4. architecture/persistence/scope guard;
5. the qualification tooling self-test (Node gate and clean-tree check, 26 cases);
6. production `npm audit`;
7. **real Vitest**;
8. `vite build`;
9. bundle budget;
10. Playwright 1.56.1;
11. `npx playwright install --with-deps chromium` (installs Chromium and its system libraries, using sudo, which a codespace allows without a password);
12. the full browser suite on the default build;
13. the CSP-enforced build;
14. the full browser suite again;
15. a final clean-tree check. Generated files such as `tsconfig.tsbuildinfo` are ignored; anything else that changed fails it.

**How long it takes:** about 10–20 minutes. After the preconditions, every step runs even if an earlier one fails, so the log shows everything.

**What success looks like:** the last line is

```
RESULT: ALL STEPS PASSED for commit <full commit> tree <full tree>
```

and both values equal `COMMIT-AND-TREE.txt`. Expected skips: in the default-build suite, **only** the CSP journey skips ("no policy in this build"); in the CSP suite nothing skips. Any other skip, or any `=== FAIL`, means A-1 has not passed.

**Return the evidence:**
1. In the Explorer, open `apps/web`.
2. Long-press `qualification-<sha7>.log` and choose **Download…**.
3. Save it to Files, then send it back.

The log is ignored by Git, so it never makes the tree dirty.

**Alternative evidence for A-1:** if you choose to push (§9), the push runs the same workflow on GitHub. The run ID and URL for the exact commit are equivalent evidence.

## 7a. Updating a codespace that already has an earlier handoff

Use this when a new handoff ZIP replaces one you imported before. For example, the A-1 remediation replaces `e17c252`, which your codespace already has.

1. Stop any running `npm run dev` or `npm run preview` (trash-can icon).
2. Upload the new ZIP into the Explorer as in §2.
3. Run the commands below, replacing `NEWZIP` with the new file's exact name (for example `NORTHSTAR-5.0.0-handoff-0123abc.zip`). The change report and `START-HERE.md` give the exact lines with the name filled in.

```bash
mv /workspaces/NORTHSTAR-2.0/NEWZIP /workspaces/northstar-import/   # move the upload out of the repository first
cd /workspaces/NORTHSTAR-2.0
rm -f apps/web/tsconfig.tsbuildinfo          # generated by the earlier run; older handoffs did not ignore it
git status --short                            # must print nothing; if it lists files, see Troubleshooting
cd /workspaces/northstar-import
rm -rf NORTHSTAR-5.0.0-handoff                # the previous extracted copy (outside the repository)
python3 -m zipfile -e NEWZIP .
bash NORTHSTAR-5.0.0-handoff/import-bundle-into-codespace.sh
```

The import fast-forwards your local `northstar-5.0.0-development` from the earlier handoff to the new commit and verifies the commit and tree. If GitHub has a different version of the branch, it applies §3's cases.

4. Run `node --version`. If it does not print `v22.x`, either Rebuild Container (§4), or simply continue: `qualify.sh` switches the run to Node 22 by itself.
5. Run `cd /workspaces/NORTHSTAR-2.0/apps/web && npm ci`. This installs the dependencies for the new commit.
6. Run qualification as in §7.

## 8. Daily use after the first time

1. Open `https://github.com/codespaces` and tap your codespace.
2. Run `cd /workspaces/NORTHSTAR-2.0/apps/web && npm run dev -- --host 0.0.0.0`.
3. Open port 5173.

**Quota and cleanup:**
- Codespaces stop automatically after about 30 idle minutes.
- To stop one yourself, open `https://github.com/codespaces`, tap **⋯** next to it, then **Stop codespace**. This saves your monthly quota.
- Deleting a codespace deletes any local commits that were never pushed. The handoff ZIP can always re-import them.

## 9. Publishing the branch to GitHub (only when you choose)

Nothing in this guide requires a push. When you decide to publish the development branch, run **one** of these in a terminal:

```bash
cd /workspaces/NORTHSTAR-2.0
git status --short | wc -l                                   # must print 0
git push -u origin northstar-5.0.0-development               # Case A (branch not on GitHub yet)
git push origin northstar-5.0.0-development                  # Case B (fast-forward of an older GitHub branch)
```

- **Never** use `--force`. In Case C, do not push.
- The codespace already holds GitHub credentials for this repository. No token or password is needed, and none should be pasted anywhere.

**What a push triggers:**
- the `NORTHSTAR Web Qualification` workflow (A-1 evidence). If it does not start, open **Actions → NORTHSTAR Web Qualification → Run workflow** and choose the branch.
- if you have connected the isolated Cloudflare Pages preview project, a preview build (see `CLOUDFLARE-PAGES-ISOLATED-PREVIEW-GUIDE.md`).

**What a push does not trigger:**
- the 4.4 GitHub Pages workflow, the Phase 3/4 workflows, or the Canvas bridge Worker deployment. Their triggers name other branches, so pushing this branch does not run them.
- **Do not open a pull request into `main`.** That would run the 4.4 Phase 3/4 checks and is not part of Phase 5.0.0.

## Troubleshooting

| Symptom | What to do |
|---|---|
| `STOP: the working tree has uncommitted changes` | Usually the ZIP is still in the repository folder: rerun the `mv` line in §2. After an earlier qualification run, delete the generated `apps/web/tsconfig.tsbuildinfo` (`rm -f apps/web/tsconfig.tsbuildinfo`). Handoffs from `c97374d` on ignore it. For anything else, `git status --short` shows the files. If you made edits you want to keep, run `git stash` first, then later run `git stash pop`. |
| `STOP: local branch ... has commits that are not in the handoff` | A previous local branch has other work. Nothing was changed. Keep it under another name with `git branch -m northstar-5.0.0-development northstar-5.0.0-development-old`, then rerun the import |
| `STOP: could not query GitHub` / `could not fetch GitHub's` | The import needs a real answer from GitHub to know whether the branch exists, so it fails closed instead of assuming the branch is missing. Check that the codespace is online (`git ls-remote origin` should list branches), then rerun the import. If it keeps failing, stop and rebuild or reopen the codespace; nothing has been changed |
| `the bundle failed verification` | The upload was damaged or incomplete. Upload the ZIP again |
| Port 5173 not in the Ports tab | Tap **Add Port** and enter `5173` |
| "Blocked request. This host is not allowed" | The project already allows `*.app.github.dev`. Check that you are on the handoff commit (§3), then restart the server |
| The app page is blank or stale | Pull down to reload. For the production preview (4173), the service worker may serve the previous build once; reload a second time |
| `qualify.sh`: `RESULT: NOT RUN (precondition failed)` | The lines above it say which precondition failed. **Node:** rebuild the container (§4), or run `nvm install 22 && nvm use 22` in the same terminal, then run it again. **Clean tree:** the listed files are real changes; commit, stash or remove them. **Generated outputs:** the `.gitignore` is not the handoff's; re-import (§7a) |
| `qualify.sh`: "Update npm installer" fails | Run `npm install --global npm@11.6.2` and read the error. In the NORTHSTAR container this works without sudo |
| `qualify.sh`: port 4173 already in use | A preview server is still running. Stop it (trash-can icon) and run again |
| No Codespaces access or quota left | A-1 can also be satisfied by pushing (§9) and sending the GitHub Actions run for the commit. A computer is needed only if neither is possible |
