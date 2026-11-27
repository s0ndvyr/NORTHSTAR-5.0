const CACHE_NAME = "northstar-shell-v5.0.0";
const APP_SHELL = ["./", "./index.html", "./manifest.webmanifest", "./northstar-icon.svg"];
// Hashed build assets are cached on first use under a fixed cache name, so without a bound every deployment's files
// would accumulate forever. Keep the most recent assets (a few builds' worth) and drop the oldest.
const MAX_ASSET_ENTRIES = 60;

async function trimAssetCache(cache) {
  const shell = new Set(APP_SHELL.map(path => new URL(path, self.registration.scope).href));
  const assets = (await cache.keys()).filter(request => !shell.has(request.url));
  const excess = assets.length - MAX_ASSET_ENTRIES;
  // cache.keys() returns entries in insertion order, so the oldest are first.
  for (let index = 0; index < excess; index += 1) await cache.delete(assets[index]);
}

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith("northstar-shell-") && key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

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
