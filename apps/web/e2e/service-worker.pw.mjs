import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";

// NSX-022: service-worker lifecycle against the real public/sw.js, served by the real server (no request routing).
// Every build registers the worker as sw.js?v=<build id>, so a "new deployment" is the same file under a new ?v= value,
// exactly as in production. (Until 2026-11-29 this fixture rewrote CACHE_NAME through context.route; A-1 on e17c252
// showed the pinned Playwright 1.56.1 never applied that route to the worker's own script fetch, so the real file was
// installed. The product had the matching defect: sw.js and its URL never changed between deployments.)
const SW_SOURCE = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");
async function cacheNames(page) { return page.evaluate(() => caches.keys()); }
async function controlled(page) {
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
}
async function cachedPaths(page, name) {
  return page.evaluate(async cacheName => (await (await caches.open(cacheName)).keys()).map(request => new URL(request.url).pathname), name);
}
async function entryAssets(page) {
  return page.evaluate(() => [...document.querySelectorAll('script[src], link[rel="stylesheet"][href]')].map(element => new URL(element.src || element.href).pathname).filter(path => path.startsWith("/assets/")));
}
async function registerDeployment(page, buildId) {
  await page.evaluate(async id => { await navigator.serviceWorker.register("/sw.js?v=" + encodeURIComponent(id)); }, buildId);
}

test("each build registers its own worker; a new deployment replaces the old cache, and the app still opens offline", async ({ page, context }) => {
  // Negative control for the old defect: the cache name may not be a constant baked into the file.
  expect(SW_SOURCE).not.toMatch(/const CACHE_NAME = "northstar-shell-/);
  await page.goto("/");
  await controlled(page);

  // This build's worker: registered under its build ID, with that deployment's shell and entry bundle precached.
  const scriptURL = await page.evaluate(() => navigator.serviceWorker.controller.scriptURL);
  const buildId = new URL(scriptURL).searchParams.get("v");
  expect(new URL(scriptURL).pathname).toBe("/sw.js");
  // The build ID starts with the product version from package.json (5.0.0 in Phase 5.0.0, 5.0.1 since Phase 5.0.1).
  const version = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version.replaceAll(".", "\\.");
  expect(buildId).toMatch(new RegExp("^" + version + "-([0-9a-f]{7}|unknown)(-dirty)?-\\d{14}$"));
  await expect.poll(() => cacheNames(page)).toEqual(["northstar-shell-" + buildId]);
  const entry = await entryAssets(page);
  expect(entry.length).toBeGreaterThan(0);
  expect(await cachedPaths(page, "northstar-shell-" + buildId)).toEqual(expect.arrayContaining(["/", "/index.html", ...entry]));

  // A cache left by a pre-2026-11-29 build (constant name) must be cleaned up too.
  await page.evaluate(async () => { await (await caches.open("northstar-shell-v5.0.0")).put("/legacy-probe", new Response("old")); });

  // The next deployment: same file, new build ID. Install precaches, activate deletes every older northstar-shell-* cache.
  await registerDeployment(page, "qualification-deployment-2");
  await expect.poll(() => cacheNames(page), { timeout: 15_000 }).toEqual(["northstar-shell-qualification-deployment-2"]);
  expect(await cachedPaths(page, "northstar-shell-qualification-deployment-2")).toEqual(expect.arrayContaining(["/", "/index.html", ...entry]));
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toMatch(/\/sw\.js\?v=qualification-deployment-2$/);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: /^Good (morning|afternoon|evening)!$/ })).toBeVisible();
  await context.setOffline(false);
});

test("a malformed build ID cannot choose an arbitrary cache name", async ({ page }) => {
  await page.goto("/");
  await controlled(page);
  await registerDeployment(page, "../../evil name");
  await expect.poll(() => cacheNames(page), { timeout: 15_000 }).toEqual(["northstar-shell-unversioned"]);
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
