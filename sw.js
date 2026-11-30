/* GymPrime offline app shell + static dependency cache.
 * Firestore data is cached/queued by Firebase's persistentLocalCache in index.html.
 */
const CACHE_NAME = 'gymprime-offline-v1';
const APP_SCOPE = self.registration.scope;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const response = await fetch(APP_SCOPE, { cache: 'reload' });
      if (response && response.ok) await cache.put(APP_SCOPE, response.clone());
    } catch (_) {}
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('gymprime-offline-') && k !== CACHE_NAME).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

function isStaticDependency(request, url) {
  if (request.method !== 'GET') return false;
  if (!['script', 'style', 'font', 'image'].includes(request.destination)) return false;
  return url.hostname === 'www.gstatic.com' ||
    url.hostname === 'cdn.jsdelivr.net' ||
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com';
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  // App navigation: network first, then the cached GymPrime shell (ignore ?g=... query).
  if (request.mode === 'navigate' && url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const key = new URL(url.pathname || '/', self.location.origin).href;
          await cache.put(key, response.clone());
        }
        return response;
      } catch (_) {
        const key = new URL(url.pathname || '/', self.location.origin).href;
        const cached = await cache.match(key, { ignoreSearch: true }) || await cache.match(APP_SCOPE, { ignoreSearch: true });
        if (cached) return cached;
        return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GymPrime</title><main style="font:16px sans-serif;padding:24px;direction:rtl"><h2>GymPrime</h2><p>افتح التطبيق مرة واحدة مع اتصال الإنترنت حتى يتم حفظ نسخة التشغيل على هذا الجهاز.</p></main>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      }
    })());
    return;
  }

  // Cache Firebase SDK / Excel / chart / font files after their first successful online load.
  if (isStaticDependency(request, url)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response && (response.ok || response.type === 'opaque')) await cache.put(request, response.clone());
      return response;
    })());
  }
});
