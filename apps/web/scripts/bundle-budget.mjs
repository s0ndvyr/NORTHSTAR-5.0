// Authoritative NORTHSTAR production bundle budgets (KiB = 1024 bytes). Used by scripts/check-bundle-budget.mjs (the
// qualification step), by vite.config.ts (per-chunk warning threshold) and by scripts/bundle-budget.test.mjs.
//
// 2026-11-30, owner-approved expansion (Phase 5.0.1 closure, decision OD-501-06): JavaScript raw 650 -> 800,
// JavaScript gzip 200 -> 250, CSS raw 100 -> 125, combined JavaScript + CSS gzip 230 -> 300. CSS gzip is not part of
// the approved change and stays 30. Budgets measure the SUM of all emitted assets of a kind, so code-splitting alone
// does not reduce the measured total.
export const BUNDLE_BUDGETS = Object.freeze({
  javascriptRawKiB: 800,
  javascriptGzipKiB: 250,
  cssRawKiB: 125,
  cssGzipKiB: 30,
  totalGzipKiB: 300,
});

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
  ];
  const failures = rows.filter(([, actual, budget]) => !Number.isFinite(actual) || actual < 0 || actual > budget).map(([label]) => label);
  return { rows, failures, passed: failures.length === 0 };
}
