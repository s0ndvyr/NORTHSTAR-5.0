// Negative and boundary tests for the production bundle budget (owner-approved values, 2026-11-30).
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BUNDLE_BUDGETS, VITE_CHUNK_WARNING_KB, WORLD_STYLESHEET, evaluateBundleBudget } from "./bundle-budget.mjs";

const within = { javascriptRawKiB: 650, javascriptGzipKiB: 195, cssRawKiB: 96, cssGzipKiB: 18 };

describe("bundle budget (qualification step)", () => {
  it("uses exactly the approved limits", () => {
    expect(BUNDLE_BUDGETS).toEqual({ javascriptRawKiB: 990, javascriptGzipKiB: 294, cssRawKiB: 140, cssGzipKiB: 30, totalGzipKiB: 320, worldCssRawKiB: 12, screenJsRawKiB: 80 });
  });

  it("passes within every limit and exactly at each limit", () => {
    expect(evaluateBundleBudget(within).passed).toBe(true);
    expect(evaluateBundleBudget({ javascriptRawKiB: 990, javascriptGzipKiB: 290, cssRawKiB: 140, cssGzipKiB: 30 })).toMatchObject({ passed: true, failures: [] });
    expect(evaluateBundleBudget({ javascriptRawKiB: 990, javascriptGzipKiB: 294, cssRawKiB: 140, cssGzipKiB: 26 })).toMatchObject({ passed: true, failures: [] });
    // D-5065-01: at 294 + 30 = 324 the unchanged combined limit (320) binds.
    expect(evaluateBundleBudget({ javascriptRawKiB: 990, javascriptGzipKiB: 294, cssRawKiB: 140, cssGzipKiB: 30 }).failures).toEqual(["Total gzip"]);
  });

  it.each([
    ["JavaScript raw", { javascriptRawKiB: 990.01 }],
    ["JavaScript gzip", { javascriptGzipKiB: 294.01 }],
    ["CSS raw", { cssRawKiB: 140.01 }],
    ["CSS gzip", { cssGzipKiB: 30.01 }],
    ["Largest world CSS raw", { worldCssRawKiB: 12.01 }],
    ["Largest screen file raw", { screenJsRawKiB: 80.01 }],
  ])("fails when %s exceeds its limit", (label, change) => {
    const result = evaluateBundleBudget({ ...within, ...change });
    expect(result.passed).toBe(false);
    expect(result.failures).toContain(label);
  });

  it("enforces the combined JavaScript + CSS gzip limit as its own rule", () => {
    // The combined limit is also proven on its own with a tighter value (D-5065-01: at today's values it binds first).
    expect(evaluateBundleBudget({ ...within, javascriptGzipKiB: 249, cssGzipKiB: 29 }).rows.find(row => row[0] === "Total gzip")).toEqual(["Total gzip", 278, 320]);
    expect(evaluateBundleBudget({ ...within, javascriptGzipKiB: 249, cssGzipKiB: 29 }, { ...BUNDLE_BUDGETS, totalGzipKiB: 277 }).failures).toEqual(["Total gzip"]);
    expect(evaluateBundleBudget({ ...within, javascriptGzipKiB: 249, cssGzipKiB: 72 }, { ...BUNDLE_BUDGETS, cssGzipKiB: Number.POSITIVE_INFINITY }).failures).toEqual(["Total gzip"]);
  });

  it("names exactly the Theme Worlds other than Midnight as world stylesheets (D-5068-02)", async () => {
    const { WORLD_IDS } = await import("../src/domain/worlds");
    for (const id of WORLD_IDS) expect(WORLD_STYLESHEET.test(id + "-Hash_12.css"), id).toBe(id !== "midnight");
    expect(WORLD_STYLESHEET.test("index-Hash_12.css")).toBe(false);
  });

  it("never passes a broken measurement", () => {
    expect(evaluateBundleBudget({ ...within, javascriptRawKiB: Number.NaN }).passed).toBe(false);
    expect(evaluateBundleBudget({ ...within, cssRawKiB: -1 }).passed).toBe(false);
  });

  it("the Vite per-chunk warning threshold equals the JavaScript raw budget (no contradictory warning)", () => {
    expect(VITE_CHUNK_WARNING_KB).toBe(1013); // floor(990 KiB × 1024 / 1000), D-5065-01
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
      // 991 KiB of incompressible-enough JavaScript: raw exceeds 990 KiB.
      let text = ""; let seed = 7;
      while (text.length < 991 * 1024) { seed = (seed * 1103515245 + 12345) >>> 0; text += seed.toString(36); }
      writeFileSync(join(dir, "app.js"), text.slice(0, 991 * 1024));
      expect(run()).toBe(1);
      // D-5068-02: a world stylesheet over its own 12 KiB limit fails even though the base CSS is tiny.
      writeFileSync(join(dir, "app.js"), "x".repeat(1024));
      writeFileSync(join(dir, "nebula-AbC123.css"), "a{}".repeat(3 * 1024));
      expect(run()).toBe(0);
      writeFileSync(join(dir, "nebula-AbC123.css"), "a{}".repeat(5 * 1024));
      expect(run()).toBe(1);
      // D-507-02: with an index.html beside the assets, only what it loads is first load; an on-demand screen file must be
      // listed for offline use and stay within 80 KiB.
      writeFileSync(join(dir, "nebula-AbC123.css"), "a{}");
      const assets = join(dir, "assets"); mkdirSync(assets);
      for (const name of ["app.css", "app.js", "nebula-AbC123.css"]) writeFileSync(join(assets, name), readFileSync(join(dir, name)));
      writeFileSync(join(assets, "Screen-AbC123.js"), "y".repeat(2048));
      const html = listed => `<link rel="stylesheet" href="/assets/app.css"><script type="module" src="/assets/app.js"></script>${listed ? '<link rel="x-northstar-chunk" href="/assets/Screen-AbC123.js">' : ""}`;
      const runIn = () => { try { execFileSync(process.execPath, [script], { env: { ...process.env, NORTHSTAR_BUNDLE_DIR: assets }, stdio: "pipe" }); return 0; } catch (error) { return error.status; } };
      writeFileSync(join(dir, "index.html"), html(false));
      expect(runIn(), "an unlisted screen would not open offline").toBe(1);
      writeFileSync(join(dir, "index.html"), html(true));
      expect(runIn()).toBe(0);
      writeFileSync(join(assets, "Screen-AbC123.js"), text.slice(0, 81 * 1024));
      expect(runIn(), "a screen over 80 KiB").toBe(1);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
