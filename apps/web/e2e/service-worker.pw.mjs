import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

// NSX-022: service-worker lifecycle against the real public/sw.js. The script is served through context.route so a test
// can publish a "new deployment" (a different CACHE_NAME) without a special server. Chromium's own update check for an
// unchanged script URL is not visible to Playwright routing, so the new deployment is delivered by registering the same
// script under a new URL; install/activate/cache cleanup are still the real sw.js code paths.
const SW_SOURCE = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");
const withCacheName = name => SW_SOURCE.replace(/const CACHE_NAME = "[^"]+";/, `const CACHE_NAME = "${name}";`);

async function serveWorker(context, name) {
  await context.unroute(/\/sw\.js(\?.*)?$/).catch(() => {});
  await context.route(/\/sw\.js(\?.*)?$/, route => route.fulfill({ status: 200, contentType: "text/javascript", headers: { "Cache-Control": "no-cache" }, body: withCacheName(name) }));
}
async function cacheNames(page) { return page.evaluate(() => caches.keys()); }
async function controlled(page) {
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
}

test.beforeEach(async ({ context }) => { await serveWorker(context, "northstar-shell-v5.0.0"); });

test("a new deployment's worker replaces the old cache, and the app still opens offline", async ({ page, context }) => {
  expect(SW_SOURCE).toMatch(/const CACHE_NAME = "northstar-shell-v[\d.]+";/);
  await page.goto("/");
  await controlled(page);
  await expect.poll(() => cacheNames(page)).toEqual(["northstar-shell-v5.0.0"]);

  await serveWorker(context, "northstar-shell-v5.0.1");
  await page.evaluate(async () => { await navigator.serviceWorker.register("/sw.js?deployment=2"); });
  await expect.poll(() => cacheNames(page), { timeout: 15_000 }).toEqual(["northstar-shell-v5.0.1"]);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: /Make today/ })).toBeVisible();
  await context.setOffline(false);
});

test("the asset cache stays bounded and never evicts the app shell or its entry bundle", async ({ page, context }) => {
  await context.route(/\/qualification-asset-\d+\.js$/, route => route.fulfill({ status: 200, contentType: "text/javascript", body: "window.__qa = (window.__qa || 0) + 1;" }));
  await page.goto("/");
  await controlled(page);
  const result = await page.evaluate(async () => {
    for (let i = 0; i < 90; i++) await new Promise((resolve, reject) => { const s = document.createElement("script"); s.src = "/qualification-asset-" + i + ".js"; s.onload = resolve; s.onerror = reject; document.head.appendChild(s); });
    await new Promise(resolve => setTimeout(resolve, 800));
    const cache = await caches.open((await caches.keys())[0]);
    const paths = (await cache.keys()).map(request => new URL(request.url).pathname);
    const entry = [...document.querySelectorAll('script[src], link[rel="stylesheet"][href]')].map(element => new URL(element.src || element.href).pathname).filter(path => path.startsWith("/assets/"));
    return { assets: paths.filter(path => path.startsWith("/qualification-asset-")).length, shell: paths.filter(path => !path.startsWith("/qualification-asset-") && !path.startsWith("/assets/")).sort(), entry, entryCached: entry.every(path => paths.includes(path)) };
  });
  expect(result.assets).toBeGreaterThan(0);
  expect(result.assets).toBeLessThanOrEqual(60);
  expect(result.shell).toEqual(expect.arrayContaining(["/", "/index.html", "/manifest.webmanifest", "/northstar-icon.svg"]));
  // The app's own bundle must survive trimming, or the next offline launch is blank.
  expect(result.entry.length).toBeGreaterThan(0);
  expect(result.entryCached).toBe(true);
});
