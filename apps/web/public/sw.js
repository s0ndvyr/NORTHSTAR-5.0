// Each build registers this worker as sw.js?v=<build id> (src/main.tsx, serviceWorkerBuildId in build-info.ts), so
// every deployment is a new worker: install precaches that deployment's shell and entry assets, and activate deletes
// every older northstar-shell-* cache. Before 2026-11-29 the name was a constant ("northstar-shell-v5.0.0") and the
// script URL never changed, so a real deployment never installed a new worker and none of that ever ran (A-1, e17c252).
const CACHE_PREFIX = "northstar-shell-";
const BUILD_ID = (() => {
  const value = new URL(self.location.href).searchParams.get("v") || "";
  return /^[A-Za-z0-9._-]{1,80}$/.test(value) ? value : "unversioned";
})();
const CACHE_NAME = CACHE_PREFIX + BUILD_ID;
// 5.0.6.2: the self-hosted fonts and the Home Screen icons are part of the shell, so an offline launch keeps them.
const APP_SHELL = ["./", "./index.html", "./manifest.webmanifest", "./northstar-icon.svg", "./apple-touch-icon.png", "./icon-192.png", "./icon-512.png", "./fonts/dm-sans-latin.woff2", "./fonts/manrope-latin.woff2", "./fonts/dm-mono-400-latin.woff2", "./fonts/dm-mono-500-latin.woff2"];
// Hashed build assets are cached on first use under a fixed cache name, so without a bound every deployment's files
// would accumulate forever. Keep the most recent assets (a few builds' worth) and drop the oldest.
const MAX_ASSET_ENTRIES = 60;

/** Same-origin scripts and stylesheets an index.html loads: the files the app shell cannot start without. */
function entryAssetUrls(html) {
  const urls = new Set();
  for (const match of html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="([^"]+)"/g)) {
    const url = new URL(match[1], self.registration.scope);
    if (url.origin === self.location.origin && /\.(?:js|css)$/.test(url.pathname)) urls.add(url.href);
  }
  return [...urls];
}

async function pinnedUrls(cache) {
  const pinned = new Set(APP_SHELL.map(path => new URL(path, self.registration.scope).href));
  const shell = await cache.match("./index.html");
  if (shell) for (const url of entryAssetUrls(await shell.text())) pinned.add(url);
  return pinned;
}

async function trimAssetCache(cache) {
  // The shell and the assets the cached index.html needs are never trimmed, or the next offline launch would be blank.
  const pinned = await pinnedUrls(cache);
  const assets = (await cache.keys()).filter(request => !pinned.has(request.url));
  const excess = assets.length - MAX_ASSET_ENTRIES;
  // cache.keys() returns entries in insertion order, so the oldest are first.
  for (let index = 0; index < excess; index += 1) await cache.delete(assets[index]);
}

/**
 * Precache the shell AND the hashed entry assets of this deployment's index.html. Activation deletes the previous
 * cache, so without the entry assets the first offline launch after an update loaded index.html whose script was gone.
 * Any failure rejects install, which keeps the previous worker and its cache in place.
 */
async function precacheShell() {
  const cache = await caches.open(CACHE_NAME);
  const response = await fetch(new Request("./index.html", { cache: "reload" }));
  if (!response.ok) throw new Error("index.html could not be fetched for precaching");
  const html = await response.clone().text();
  await cache.addAll([...APP_SHELL.filter(path => path !== "./index.html"), ...entryAssetUrls(html)]);
  await cache.put("./index.html", response);
}

self.addEventListener("install", event => {
  event.waitUntil(
    precacheShell()
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // The NORTHSTAR bridge (5.0.1) is never cached or answered from cache: provider data lives only in IndexedDB, and
  // OAuth redirects must reach the network.
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE_NAME).then(cache => cache.put("./index.html", copy));
          }
          return response;
        })
        .catch(async () => (await caches.match("./index.html")) || (await caches.match("./")))
    );
    return;
  }

  const isStaticAsset = ["script", "style", "image", "font"].includes(request.destination);
  if (!isStaticAsset) return;
  event.respondWith(
    caches.match(request).then(cached => {
      if (cached) return cached;
      return fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE_NAME).then(async cache => { await cache.put(request, copy); await trimAssetCache(cache); }));
        }
        return response;
      });
    })
  );
});
