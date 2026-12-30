/* VayuDrishti public-shell service worker. Caches only public static assets; never caches API or auth responses. */
const CACHE = 'vayu-public-shell-v1';
const PUBLIC_ASSETS = ['/', '/login', '/auth/login-landscape.jpg', '/icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PUBLIC_ASSETS).catch(() => null)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Never cache API responses, auth routes, or RSC payloads.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/_next/data/')) return;
  if (req.headers.get('authorization')) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() => caches.match('/') || Response.error())
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.ok && (url.pathname.startsWith('/_next/static/') || PUBLIC_ASSETS.includes(url.pathname))) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => null);
          }
          return res;
        })
        .catch(() => cached || Response.error());
      return cached || network;
    })
  );
});
