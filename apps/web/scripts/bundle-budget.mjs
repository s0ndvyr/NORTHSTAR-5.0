// Authoritative NORTHSTAR production bundle budgets (KiB = 1024 bytes). Used by scripts/check-bundle-budget.mjs (the
// qualification step), by vite.config.ts (per-chunk warning threshold) and by scripts/bundle-budget.test.mjs.
//
// 2026-11-30, owner-approved expansion (Phase 5.0.1 closure, decision OD-501-06): JavaScript raw 650 -> 800,
// JavaScript gzip 200 -> 250, CSS raw 100 -> 125, combined JavaScript + CSS gzip 230 -> 300. CSS gzip is not part of
// the approved change and stays 30. Budgets measure the SUM of all emitted assets of a kind, so code-splitting alone
// does not reduce the measured total.
//
// 2026-12-10, owner-approved amendment for 5.0.5.7 (Developer Console; docs/5.0.5.7/DECISIONS-5.0.5.7.md D-5057-01):
// JavaScript raw 800 -> 880 and CSS raw 125 -> 135; then (D-5057-01b, same day) JavaScript gzip 250 -> 262 after the
// measured console exceeded it; then (D-5057-01c, same day) JavaScript raw 880 -> 890 for the data-source integrity fix.
// 2026-12-11 (5.0.6, D-5061-01): JavaScript raw 890 -> 925 and gzip 262 -> 272 for the 5.0.6.1 course workspace,
// appearance store and behaviour/presentation split. CSS gzip 30 and combined gzip 300 are unchanged.
// 2026-12-17 (5.0.6.3, D-5064-03): JavaScript raw 925 -> 975, gzip 272 -> 288, combined gzip 300 -> 320 for the
// academic organization phase (marking periods, Assignments overhaul, coursework widgets). CSS 135 / 30 unchanged.
// Route splitting with service-worker precaching (audit D-4) remains the planned long-term answer.
// 2026-12-18 (5.0.6.5, milestone 5.0.6.4.1, D-5065-01): JavaScript raw 975 -> 990, gzip 288 -> 294, CSS raw 135 -> 140
// for per-widget artwork, widget favorites/recents, the Device widget, assignment launch actions and the top-bar marking
// period. CSS gzip 30 and combined gzip 320 are unchanged (294 + 30 = 324 > 320, so the combined limit binds again).
// 2026-12-20 (5.0.6.8, D-5068-02, resolves audit D-4 for Theme Worlds): each Theme World other than Midnight is its own
// stylesheet, fetched only when chosen. CSS is now measured as a FIRST LOAD: the base stylesheet(s) plus the LARGEST
// world (the worst case of a first visit in that world); every world file also has its own limit (12 KiB raw). Total
// gzip is JavaScript plus that first-load CSS. All other limits are unchanged.
// 2026-12-21 (5.0.7, D-507-02, resolves audit D-4): large screens are separate JavaScript files loaded when opened and
// precached by the service worker. JavaScript is measured as the FIRST LOAD (what index.html loads); every on-demand
// screen file has its own limit (80 KiB raw), and every JavaScript file must be either first-load or listed for offline
// use. All other limits are unchanged.
export const BUNDLE_BUDGETS = Object.freeze({
  javascriptRawKiB: 990,
  javascriptGzipKiB: 294,
  cssRawKiB: 140,
  cssGzipKiB: 30,
  totalGzipKiB: 320,
  worldCssRawKiB: 12,
  screenJsRawKiB: 80,
});

/** A Theme World stylesheet as Vite names it (src/worlds/<id>.css; Midnight is the base design and has none). */
export const WORLD_STYLESHEET = /^(nebula|ember|glass|frost|aurora|light)-[A-Za-z0-9_-]+\.css$/;

/** Vite's chunkSizeWarningLimit is in kB (1000 bytes) per chunk; a single chunk may use the whole JavaScript budget. */
export const VITE_CHUNK_WARNING_KB = Math.floor((BUNDLE_BUDGETS.javascriptRawKiB * 1024) / 1000);

/**
 * Pure evaluation: measurements in KiB -> rows and failures. A measurement equal to its budget passes; anything above
 * fails. Non-finite or negative measurements fail (a broken measurement must never pass qualification).
 */
export function evaluateBundleBudget(measured, budgets = BUNDLE_BUDGETS) {
  const rows = [
    ["JavaScript raw", measured.javascriptRawKiB, budgets.javascriptRawKiB],
    ["JavaScript gzip", measured.javascriptGzipKiB, budgets.javascriptGzipKiB],
    ["CSS raw", measured.cssRawKiB, budgets.cssRawKiB],
    ["CSS gzip", measured.cssGzipKiB, budgets.cssGzipKiB],
    ["Total gzip", measured.javascriptGzipKiB + measured.cssGzipKiB, budgets.totalGzipKiB],
    ["Largest world CSS raw", measured.worldCssRawKiB ?? 0, budgets.worldCssRawKiB],
    ["Largest screen JavaScript raw", measured.screenJsRawKiB ?? 0, budgets.screenJsRawKiB],
  ];
  const failures = rows.filter(([, actual, budget]) => !Number.isFinite(actual) || actual < 0 || actual > budget).map(([label]) => label);
  return { rows, failures, passed: failures.length === 0 };
}
