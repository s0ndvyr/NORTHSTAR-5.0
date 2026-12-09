# NORTHSTAR 5.0.0 — Cloudflare Pages Isolated Preview Guide

**Date:** 2026-11-28 · **Scope:** an owner-run, persistent **development preview** of the NORTHSTAR 5.0 React/Vite app. This is not a hosting decision: the hosting target and response headers are deferred to 5.0.6 (owner decision D-4). This guide changes nothing by itself. Every step is yours to take in the Cloudflare dashboard, and none of them touches the production site.

## 1. What exists today (inspected in the repository, 2026-11-28)

| Deployment path | What it deploys | Trigger | Relation to 5.0 |
|---|---|---|---|
| `.github/workflows/github-pages-production-preview.yml` | The **4.4 static dashboard** (root `index.html`, `manifest.json`, `styles/`) to GitHub Pages: production from `main` at `s0ndvyr.github.io/NORTHSTAR-2.0`, plus a `/preview/` copy from `northstar-4.4.8.3.1-stabilization` | `workflow_run` after "NORTHSTAR Phase 4 tests" succeed on the 4.4 branches it lists | **Must not be reused for 5.0.** It copies root static files and knows nothing about `apps/web/`. Left unchanged (NSX-028: 4.4 frozen) |
| `.github/workflows/deploy-canvas-bridge.yml` + root `wrangler.jsonc` | The Cloudflare **Worker** `northstar-bridge` (`canvas-bridge/worker.js`), the legacy Canvas bridge | Pushes to listed 4.4 branches that touch `canvas-bridge/**` or `wrangler.jsonc` | Unrelated to the 5.0 web app. Left unchanged. Do not point a Pages project at the repository root, where this Worker config lives |
| `.github/workflows/northstar-web-qualification.yml` | Nothing; tests only | Pushes and PRs on `northstar-5.0.0-development` touching `apps/web/**` | The 5.0 CI used for A-1 |
| Cloudflare Pages | **No Pages project or Pages configuration exists in the repository.** If your Cloudflare account has a Pages project connected to this repository for 4.4, leave it unchanged and create the separate project below | — | — |

**Recommendation:** create a **new, separate Cloudflare Pages project** connected to the same GitHub repository and limited to `apps/web/`.
- It cannot affect the GitHub Pages production site (a different service).
- It cannot affect the `northstar-bridge` Worker (a different Cloudflare product, with its own configuration at the repository root).
- It cannot affect any existing Pages project (separate projects never share deployments).

## 2. Build settings (verified against the source)

| Setting | Value | Verified how |
|---|---|---|
| Framework preset | **None**, or **React (Vite)**; the fields below override it either way | Cloudflare's React (Vite) preset uses `npm run build` and `dist` |
| Production branch | See §3 (recommended: `northstar-5.0.0-development`) | — |
| Root directory (advanced) | **`apps/web`** | The 5.0 app's `package.json`, `package-lock.json`, `vite.config.ts` and `index.html` are in `apps/web/`. The repository root is the 4.4 app and Worker |
| Build command | **`npm ci && npm run build`** | `apps/web/package.json`: `"build": "tsc -b && vite build"`. `npm ci` installs exactly the lockfile. Pages may also install dependencies itself when it sees the lockfile; running `npm ci` again is harmless |
| Build output directory | **`dist`** (relative to the root directory) | `vite.config.ts`: `build.outDir: "dist"` |
| Environment variable | **`NODE_VERSION` = `22`** (both Production and Preview environments) | CI uses Node 22, and `package.json` requires `>=20.19.0`. Pages build image v3 already defaults to Node 22, but setting it pins the version |

**Single-page routes work without extra files.**
- `vite.config.ts` uses `base: "/"`, which suits a `*.pages.dev` hostname.
- Pages serves `index.html` for unknown paths when the site has no top-level `404.html`. The app has none, so deep links such as `/assignments/<id>` load the app.
- Do not add `_redirects` or `_headers`. Headers belong to the D-4 hosting decision in 5.0.6.

**Preview identity is automatic.** Pages sets `CF_PAGES=1`, `CF_PAGES_COMMIT_SHA` and `CF_PAGES_BRANCH` during the build, and `vite.config.ts` puts them into the build. Every page shows `PREVIEW · 5.0.0 · <sha7>`, and **Settings → About this build** shows "Built by: Cloudflare Pages", the full commit and the branch.

**Default build only.** The CSP-enforced build (`NORTHSTAR_CSP=enforce`) stays a CI check until A-1 passes. Do not change the build command for it.

## 3. Owner-side steps (Cloudflare dashboard in Safari)

**Before you start:**
- The branch must be on GitHub. Pages builds only what GitHub has, so do `CODESPACES-IPAD-SETUP-GUIDE.md` §9 first.
- These steps are yours. I have not connected, created or changed anything in Cloudflare.

### Step 1: Create the project (a Pages project, not a Worker)

1. Go to `https://dash.cloudflare.com` → **Workers & Pages** → **Create application**.
2. Choose the **Pages** tab, then **Connect to Git** (or **Import an existing Git repository**).
   - If the page only offers Workers, use the link to deploy **Pages** instead.
   - **Do not create a Worker from this repository:** a Worker import would read the root `wrangler.jsonc`, which belongs to `northstar-bridge`.
3. Choose GitHub and select **`s0ndvyr/NORTHSTAR-2.0`**.
   - If Cloudflare's GitHub app cannot see the repository, GitHub shows its own permission screen. Grant access to this repository only.
4. **Project name:** something clearly separate, for example **`northstar-5-preview`**. The project's address becomes `northstar-5-preview.pages.dev`.

### Step 2: Set the build configuration

1. **Production branch:** `northstar-5.0.0-development`. See "Why this branch" below.
2. **Build settings:** the values in §2:
   - root directory `apps/web`
   - build command `npm ci && npm run build`
   - output directory `dist`
3. **Environment variables:** `NODE_VERSION` = `22`.
4. Tap **Save and Deploy**.
5. Wait for the first build to succeed, then open `https://northstar-5-preview.pages.dev/`.
6. Check that the badge commit equals the commit you pushed.

**Why this branch:**
- In Cloudflare's terms, "production" here means only the main address of *this isolated preview project*. It is not NORTHSTAR production.
- The NORTHSTAR production site stays on GitHub Pages from `main`, untouched.
- No custom domain is added. Do not add one: domains are part of D-4.

### Step 3: Limit preview builds

1. Go to **Settings → Build → Branch control**.
2. Keep **Enable automatic production branch deployments** on, so every push to the 5.0 development branch updates the preview.
3. Under **Preview branches**, choose **Custom branches**:
   - **Include:** `northstar-5.0.*`
   - **Exclude:** `main` and `northstar-4.*`

With these rules:
- future 5.0 work branches get their own preview addresses (`<branch>.northstar-5-preview.pages.dev`; the branch name is lowercased, and characters such as `.` or `/` become `-`);
- 4.4 branches never build in this project.

If you prefer, choose **None** to build only the development branch.

### Step 4 (optional): Restrict who can open previews

1. Go to **Settings → General** and enable the access policy for preview deployments.
2. This protects preview addresses with Cloudflare Access. It does not protect the project's main `*.pages.dev` address.

Without it, the addresses are public but unlisted:
- Pages adds `X-Robots-Tag: noindex` to previews.
- The app contains only the labelled demo data, plus whatever you enter, which stays in your own browser.

## 4. Alternative: preview-only (strictest)

1. Set the **Production branch** to `main`.
2. Turn **off** "Enable automatic production branch deployments".
3. Set **Preview branches** to **Custom**, with Include `northstar-5.0.0-development`.

The development branch is then reachable only at its branch alias, `northstar-5-0-0-development.northstar-5-preview.pages.dev`.

The first build at creation will try `main`, which does not contain `apps/web/`. It fails harmlessly and deploys nothing. This alternative takes more steps, but nothing is ever deployed as this project's "production".

## 5. Day-to-day

1. Commit in the codespace, then push (`git push origin northstar-5.0.0-development`).
2. Cloudflare builds automatically in a few minutes.
3. Reload the preview and check that the badge shows the new commit.

**If a build fails,** open **Deployments → the failed deployment → View build log**. The usual causes are:
- a wrong root directory (it must be `apps/web`);
- a missing `NODE_VERSION`.

**To roll back the preview,** open **Deployments**, tap **⋯** on an earlier deployment, then **Rollback**. This affects only this preview project.

## 6. What this does not do

- It does not deploy production, change `main`, change GitHub Pages, change the 4.4 workflows, change the `northstar-bridge` Worker or add a domain.
- It does not choose 5.0's host or headers. That is D-4, deferred to 5.0.6. R-11 (`frame-ancestors`) stays open until then.
- It is not A-1. The Pages build runs `tsc -b && vite build` only, without tests, so its success is not qualification.
