// Negative and boundary tests for the production bundle budget (owner-approved values, 2026-11-30).
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BUNDLE_BUDGETS, VITE_CHUNK_WARNING_KB, evaluateBundleBudget } from "./bundle-budget.mjs";

const within = { javascriptRawKiB: 650, javascriptGzipKiB: 195, cssRawKiB: 96, cssGzipKiB: 18 };

describe("bundle budget (qualification step)", () => {
  it("uses exactly the approved limits", () => {
    expect(BUNDLE_BUDGETS).toEqual({ javascriptRawKiB: 925, javascriptGzipKiB: 272, cssRawKiB: 135, cssGzipKiB: 30, totalGzipKiB: 300 });
  });

  it("passes within every limit and exactly at each limit", () => {
    expect(evaluateBundleBudget(within).passed).toBe(true);
    expect(evaluateBundleBudget({ javascriptRawKiB: 925, javascriptGzipKiB: 272, cssRawKiB: 135, cssGzipKiB: 28 })).toMatchObject({ passed: true, failures: [] });
    expect(evaluateBundleBudget({ javascriptRawKiB: 925, javascriptGzipKiB: 270, cssRawKiB: 135, cssGzipKiB: 30 })).toMatchObject({ passed: true, failures: [] });
    // D-5061-01: at 272 + 30 the unchanged combined limit (300) binds.
    expect(evaluateBundleBudget({ javascriptRawKiB: 925, javascriptGzipKiB: 272, cssRawKiB: 135, cssGzipKiB: 30 }).failures).toEqual(["Total gzip"]);
  });

  it.each([
    ["JavaScript raw", { javascriptRawKiB: 925.01 }],
    ["JavaScript gzip", { javascriptGzipKiB: 272.01 }],
    ["CSS raw", { cssRawKiB: 135.01 }],
    ["CSS gzip", { cssGzipKiB: 30.01 }],
  ])("fails when %s exceeds its limit", (label, change) => {
    const result = evaluateBundleBudget({ ...within, ...change });
    expect(result.passed).toBe(false);
    expect(result.failures).toContain(label);
  });

  it("enforces the combined JavaScript + CSS gzip limit as its own rule", () => {
    // With CSS gzip capped at 30 KiB, 272 + 30 = 302 > 300, but neither part alone reaches the total, so the combined limit cannot fail on its own with today's
    // values (recorded for the owner, OD-501-06 note). The rule itself is proven with a tighter combined limit.
    expect(evaluateBundleBudget({ ...within, javascriptGzipKiB: 249, cssGzipKiB: 29 }).rows.at(-1)).toEqual(["Total gzip", 278, 300]);
    expect(evaluateBundleBudget({ ...within, javascriptGzipKiB: 249, cssGzipKiB: 29 }, { ...BUNDLE_BUDGETS, totalGzipKiB: 277 }).failures).toEqual(["Total gzip"]);
    expect(evaluateBundleBudget({ ...within, javascriptGzipKiB: 249, cssGzipKiB: 52 }, { ...BUNDLE_BUDGETS, cssGzipKiB: Number.POSITIVE_INFINITY }).failures).toEqual(["Total gzip"]);
  });

  it("never passes a broken measurement", () => {
    expect(evaluateBundleBudget({ ...within, javascriptRawKiB: Number.NaN }).passed).toBe(false);
    expect(evaluateBundleBudget({ ...within, cssRawKiB: -1 }).passed).toBe(false);
  });

  it("the Vite per-chunk warning threshold equals the JavaScript raw budget (no contradictory warning)", () => {
    expect(VITE_CHUNK_WARNING_KB).toBe(947); // floor(925 KiB × 1024 / 1000), D-5061-01
    expect(VITE_CHUNK_WARNING_KB * 1000).toBeLessThanOrEqual(BUNDLE_BUDGETS.javascriptRawKiB * 1024);
    expect((VITE_CHUNK_WARNING_KB + 1) * 1000).toBeGreaterThan(BUNDLE_BUDGETS.javascriptRawKiB * 1024);
  });

  it("the real checker exits non-zero when an asset directory exceeds a limit, and zero when it does not", () => {
    const dir = mkdtempSync(join(tmpdir(), "northstar-budget-"));
    const script = new URL("./check-bundle-budget.mjs", import.meta.url).pathname;
    const run = () => { try { execFileSync(process.execPath, [script], { env: { ...process.env, NORTHSTAR_BUNDLE_DIR: dir }, stdio: "pipe" }); return 0; } catch (error) { return error.status; } };
    try {
      writeFileSync(join(dir, "app.css"), "a{}");
      writeFileSync(join(dir, "app.js"), "x".repeat(1024));
      expect(run()).toBe(0);
      // 926 KiB of incompressible-enough JavaScript: raw exceeds 925 KiB.
      let text = ""; let seed = 7;
      while (text.length < 926 * 1024) { seed = (seed * 1103515245 + 12345) >>> 0; text += seed.toString(36); }
      writeFileSync(join(dir, "app.js"), text.slice(0, 926 * 1024));
      expect(run()).toBe(1);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
