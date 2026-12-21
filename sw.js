/* 부산담당 얼마GO! — scoped, network-first PWA, release 20261221-6. */
"use strict";
const SITE_SCOPE = new URL(self.registration.scope);
const CACHE_PREFIX = "busan-eolma-go::" + SITE_SCOPE.href + "::";
const RELEASE = "20261221-6";
const BUILD = 6;
const CACHE = CACHE_PREFIX + RELEASE;
const asset = name => new URL(name, SITE_SCOPE).href;
const INDEX = asset("index.html");
const VERSION = asset("version.json");
const ASSETS = [INDEX, asset("manifest.json"), asset("manifest-v6.json"),
  asset("elma-go-180.png"), asset("elma-go-192.png"), asset("elma-go-512.png")];
const canonical = new Map(ASSETS.map(url => [new URL(url).pathname, url]));
canonical.set(SITE_SCOPE.pathname, INDEX);

self.addEventListener("install", event => {
  // Do not make installing the worker wait for the large integrated document.
  event.waitUntil(self.skipWaiting());
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    await self.clients.claim();
    try {
      const keys = await caches.keys();
      await Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE)
        .map(key => caches.delete(key)));
    } catch (_) { /* cache access may be unavailable */ }
  })());
});

async function network(request, ms = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try { return await fetch(request, {cache:"no-store", signal:controller.signal}); }
  finally { clearTimeout(timer); }
}

// Inspect only the first few KB, never consume the entire 6+ MB HTML before
// returning it to the browser. Cancellation is intentionally not awaited.
async function indexRelease(response) {
  const clone = response.clone();
  if (!clone.body) return null;
  const reader = clone.body.getReader();
  const decoder = new TextDecoder();
  let head = "", timer;
  try {
    return await Promise.race([(async () => {
      while (head.length < 8192) {
        const {done, value} = await reader.read();
        if (done) break;
        head += decoder.decode(value.subarray(0,8192), {stream:true});
        const match = head.match(/<meta name="elma-release" content="([0-9]+)-([0-9]+)"/);
        if (match) return {release:match[1]+"-"+match[2], build:Number(match[2])};
      }
      return null;
    })(), new Promise(resolve => { timer = setTimeout(() => resolve(null), 4000); })]);
  } finally {
    clearTimeout(timer);
    reader.cancel().catch(() => {});
  }
}
function unavailable(index = false) {
  const text = index
    ? '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>부산담당 얼마GO!</title><body style="font:16px system-ui;margin:32px;line-height:1.7"><h2>부산담당 얼마GO!</h2><p>최신 앱을 불러오지 못했습니다. 인터넷 연결을 확인한 후 다시 시도해 주세요.</p><button style="padding:12px" onclick="location.reload()">다시 열기</button></body></html>'
    : "최신 파일을 불러오지 못했습니다.";
  return new Response(text,{status:503,headers:{"Content-Type":index?"text/html; charset=utf-8":"text/plain; charset=utf-8","Cache-Control":"no-store"}});
}
async function cached(key) {
  try { return await (await caches.open(CACHE)).match(key); }
  catch (_) { return undefined; }
}
async function save(key,response,release) {
  try {
    if (key === INDEX && release !== RELEASE) { response.body?.cancel().catch(() => {}); return; }
    if (key.endsWith(".json")) {
      const manifest = await response.clone().json();
      if (manifest.name !== "부산담당 얼마GO!" || manifest.short_name !== manifest.name) { response.body?.cancel().catch(() => {}); return; }
    }
    const cache = await caches.open(CACHE);
    await cache.put(key,response);
  } catch (_) { /* cache failure must not block app use */ }
}
async function serve(request,key) {
  try {
    const response = await network(request);
    if (!response.ok) {
      const fallback = await cached(key);
      return {response:fallback || response, job:Promise.resolve()};
    }
    let release;
    if (key === INDEX) {
      const found = await indexRelease(response);
      if (!found || found.build < BUILD) {
        // A previous deployment may still be returned by a distribution cache.
        response.body?.cancel().catch(() => {});
        const fallback = await cached(key);
        return {response:fallback || unavailable(true), job:Promise.resolve()};
      }
      release = found.release;
    }
    // The caller receives the network response independently of cache writes.
    const job = key === INDEX && release !== RELEASE ? Promise.resolve() : save(key,response.clone(),release);
    return {response,job};
  } catch (_) {
    return {response:(await cached(key)) || unavailable(key === INDEX),job:Promise.resolve()};
  }
}
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== SITE_SCOPE.origin) return;
  if (url.pathname === new URL(VERSION).pathname) {
    event.respondWith(network(request,5000).catch(() => unavailable()));
    return;
  }
  const key = canonical.get(url.pathname);
  if (!key) return;
  const result = serve(request,key);
  event.respondWith(result.then(value => value.response));
  event.waitUntil(result.then(value => value.job).catch(() => {}));
});

// Only after the page has loaded, warm the current release for offline use.
// Do not hold activation, navigation, or startup UI on this work.
let warming = null;
self.addEventListener("message", event => {
  if (event.data?.type !== "PRIME_CURRENT" || event.data.release !== RELEASE) return;
  if (!warming) {
    warming = Promise.allSettled(ASSETS.map(async key => {
      if (await cached(key)) return;
      const {response,job} = await serve(key,key);
      if (response.body) response.body.cancel().catch(() => {});
      await job;
    })).finally(() => { warming = null; });
  }
  event.waitUntil(warming);
});
