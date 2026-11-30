/* GymPrime offline shell. Safe fallback: if the network is available, always prefer the live page. */
"use strict";
const GP_CACHE = "gymprime-shell-v1";
const GP_STATIC = "gymprime-static-v1";
const GP_ALLOWED_HOSTS = new Set([
  "www.gstatic.com",
  "cdn.jsdelivr.net",
  "fonts.googleapis.com",
  "fonts.gstatic.com",
  "esm.sh"
]);

self.addEventListener("install", event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith("gymprime-") && ![GP_CACHE, GP_STATIC].includes(k)).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

async function cacheResponse(cacheName, request, response) {
  try {
    if (response && (response.ok || response.type === "opaque")) {
      const cache = await caches.open(cacheName);
      await cache.put(request, response.clone());
    }
  } catch (_) {}
}

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (req.mode === "navigate" && url.origin === self.location.origin) {
    event.respondWith((async () => {
      try {
        const live = await fetch(req);
        if (live && live.ok) {
          await cacheResponse(GP_CACHE, req, live);
          const rootReq = new Request(new URL("/", self.registration.scope).href);
          await cacheResponse(GP_CACHE, rootReq, live);
        }
        return live;
      } catch (_) {
        const cache = await caches.open(GP_CACHE);
        return (await cache.match(req)) ||
          (await cache.match(new URL("/", self.registration.scope).href)) ||
          new Response("GymPrime غير متاح دون اتصال بعد. افتح التطبيق مرة واحدة بالإنترنت ثم أعد المحاولة.", {
            status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" }
          });
      }
    })());
    return;
  }

  // Cache the app's own static files and the CDN modules/fonts used by the page.
  const isOwnStatic = url.origin === self.location.origin && /\.(?:js|css|png|jpg|jpeg|webp|svg|woff2?)$/i.test(url.pathname);
  const isCdnStatic = GP_ALLOWED_HOSTS.has(url.hostname) &&
    (/\.(?:js|mjs|css|woff2?|ttf|otf)$/i.test(url.pathname) ||
      url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com");
  if (!isOwnStatic && !isCdnStatic) return;

  event.respondWith((async () => {
    const cache = await caches.open(GP_STATIC);
    try {
      const live = await fetch(req);
      if (live && live.ok) await cache.put(req, live.clone());
      return live;
    } catch (_) {
      const cached = await cache.match(req);
      return cached || new Response("", { status: 504, statusText: "Offline asset unavailable" });
    }
  })());
});
