/* 부산얼마GO install branding + network-first updates.
 * Only handles the integrated app and its installation assets.
 * Existing user preferences and saved settings are not removed.
 */
"use strict";
const SITE_SCOPE = new URL(self.registration.scope);
const CACHE_PREFIX = "busan-eolma-go::" + SITE_SCOPE.href + "::";
const CACHE = CACHE_PREFIX + "20261218-install-v4";
const asset = name => new URL(name, SITE_SCOPE).href;
const INDEX = asset("index.html");
const ASSETS = [
  INDEX,
  asset("manifest.json"),
  asset("elma-go-180.png"),
  asset("elma-go-192.png"),
  asset("elma-go-512.png")
];
const canonical = new Map(ASSETS.map(url => [new URL(url).pathname, url]));
canonical.set(SITE_SCOPE.pathname, INDEX);

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    // Cache available resources for offline use without blocking install if an
    // optional asset temporarily fails during deployment.
    const cache = await caches.open(CACHE);
    await Promise.allSettled(ASSETS.map(async url => {
      const response = await fetch(url, { cache: "reload" });
      if (response.ok) await cache.put(url, response);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    // Never clear caches belonging to other GitHub Pages projects.
    await Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== SITE_SCOPE.origin) return;
  const key = canonical.get(url.pathname);
  if (!key) return;

  // Always try the deployed file before the offline copy, so a new index,
  // manifest, or icon is fetched instead of being stuck on an older version.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request, { cache:"no-store" });
      if (response.ok) {
        try { await cache.put(key, response.clone()); } catch (_) { /* offline cache may be full */ }
      } else if (response.status >= 500) {
        const fallback = await cache.match(key);
        if (fallback) return fallback;
      }
      return response;
    } catch (error) {
      const fallback = await cache.match(key);
      if (fallback) return fallback;
      return new Response("오프라인 상태입니다. 인터넷 연결 후 다시 시도해 주세요.", {
        status:503, headers:{"Content-Type":"text/plain; charset=utf-8"}
      });
    }
  })());
});
