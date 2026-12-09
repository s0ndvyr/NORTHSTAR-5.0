# Offline qualification build (interim — NOT the project build)

Purpose: run the application's real Playwright suite (`../workspaces.pw.mjs`, with the repository's own `playwright.config.mjs`) when `npm ci` cannot reach the registry.

What is real: every file under `apps/web/src`, `index.html`, `public/` (including `sw.js`), the Playwright suite and config, Chromium, and the Playwright Test runner (`playwright/test`, aliased as `@playwright/test`; local version 1.63, CI pins 1.56.1).

What is NOT real, so a pass here is not project CI:
- The bundle is made by esbuild (`build.mjs`), not `vite build`; it reads `base` from `vite.config.ts` and mirrors Vite's `import.meta.env` values, but Vite plugins, chunking and CSS handling differ.
- `react-router-dom`, `framer-motion` and `lucide-react` are replaced by the small stand-ins in `shims/` (only the APIs App.tsx uses; no animation; neutral icons).
- `serve.mjs` stands in for `vite preview` (static files, SPA fallback to `index.html`).
- No `tsc -b`, Vitest, `npm audit` or production bundle-budget check.

Usage (esbuild, react, react-dom and playwright under `$TOOLS_NODE_MODULES`; `apps/web/node_modules/@playwright/test` must resolve to `playwright/test`):

    cd apps/web/e2e/offline-qualification
    node build.mjs ../..          # bundles ../../src into ./dist
    node serve.mjs &              # port 4173, reused by playwright.config.mjs outside CI
    cd ../.. && node node_modules/playwright/cli.js test

Service-worker update and cache-bound cases moved from the former interim harness into `../service-worker.pw.mjs` (2026-11-27); the harness was removed.

Retire this folder once `northstar-web-qualification.yml` runs green on the same commits.

Also here: `run-domain-tests.sh` (domain tests under a vitest-compatible shim, not Vitest) and `typecheck.sh` (strict tsc with stubbed React/router/vitest declarations, not `tsc -b`).
