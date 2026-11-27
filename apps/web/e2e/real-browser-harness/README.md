# Real-browser harness (interim evidence tool, not part of CI)

Used when the project toolchain (npm registry) was unreachable. `build.mjs` bundles the real domain modules and the real `StorageHealthPanel` with esbuild; `run.cjs` serves them with the real `public/sw.js` and drives real Chromium via Playwright (32 checks: WC-09 byte preservation and real quota, IndexedDB, attachment audit, Settings panel, two tabs, service-worker install/offline/update/cache bound with `sw-before.js` as negative control).
Paths in `build.mjs` point at the authoring machine's esbuild location; adjust before reuse. Replace with real Playwright journeys in `../workspaces.pw.mjs` once CI runs. A pass here is NOT a project test result.
