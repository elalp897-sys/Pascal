/* Pascal Academy offline shell. Only same-origin static app resources are cached. */
const CACHE_PREFIX = 'pascal-academy-';
const CACHE_VERSION = 'v1'; // replaced with a manifest hash during production build
const CACHE_NAME = CACHE_PREFIX + CACHE_VERSION;
const PRECACHE_ASSETS = /*__PRECACHE_ASSETS__*/ [];

function basePath() {
  return new URL(self.registration.scope).pathname;
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const base = basePath();
    const shell = [base, `${base}manifest.webmanifest`, `${base}icons/icon.svg`, `${base}icons/icon-192.png`, `${base}icons/icon-512.png`];
    const builtAssets = PRECACHE_ASSETS.map((asset) => new URL(asset, self.registration.scope).href);
    await cache.addAll([...shell, ...builtAssets]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const base = basePath();
  if (!url.pathname.startsWith(base)) return;

  // Keep the app shell fresh. Hash routes intentionally resolve to the same index.html.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request);
        if (response.ok || response.status === 404) {
          await cache.put(`${base}index.html`, response.clone());
          await cache.put(base, response.clone());
        }
        return response;
      } catch {
        return (await cache.match(`${base}index.html`)) || (await cache.match(base)) || Response.error();
      }
    })());
    return;
  }

  // Content-hashed assets and local WASM files are cached on first use.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    const update = fetch(request).then(async (response) => {
      if (response.ok && response.type === 'basic') {
        const type = response.headers.get('content-type') || '';
        if (/javascript|css|wasm|image|font|json|manifest/i.test(type) || /\.(js|css|wasm|svg|png|woff2?|json|webmanifest)$/i.test(url.pathname)) {
          await cache.put(request, response.clone());
        }
      }
      return response;
    }).catch(() => cached);
    return cached || update;
  })());
});
