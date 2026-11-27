# Real-browser harness (interim evidence tool, not part of CI)

Used when the project toolchain (npm registry) was unreachable. `build.mjs` bundles the real domain modules and the real `StorageHealthPanel` with esbuild; `run.cjs` serves them with the real `public/sw.js` and drives real Chromium via Playwright (32 checks: WC-09 byte preservation and real quota, IndexedDB, attachment audit, Settings panel, two tabs, service-worker install/offline/update/cache bound with `sw-before.js` as negative control).
Paths in `build.mjs` point at the authoring machine's esbuild location; adjust before reuse. Replace with real Playwright journeys in `../workspaces.pw.mjs` once CI runs. A pass here is NOT a project test result.

**Status 2026-11-27:** the Settings panel, archived copies, attachment audit/cleanup, race, quota, WC-09 and two-tab checks are now covered by real Playwright journeys in `../workspaces.pw.mjs`. This harness remains only for the service-worker update (changed `CACHE_NAME` deletes the old cache) and asset-cache bound cases, which need a server that can vary `sw.js`; move them to CI-run journeys when a test server with that control exists.
