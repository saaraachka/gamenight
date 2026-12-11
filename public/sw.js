// Game Night service worker. Keeps the app shell available and quick to open:
//   - pages (HTML): network first, cached copy when offline
//   - hashed build files, sounds and icons: cache first
// Live play needs the network anyway (Supabase); this only covers the shell.
// Bump CACHE to force every client to drop old files.

const CACHE = 'gn-v2';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // Supabase and anything else: straight to the network

  if (req.mode === 'navigate' || req.headers.get('accept')?.includes('text/html')) {
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok) (await caches.open(CACHE)).put(req, res.clone());
        return res;
      } catch {
        return (await caches.match(req)) || (await caches.match(new URL('./', self.registration.scope).href)) || Response.error();
      }
    })());
    return;
  }

  if (/\/(assets|sounds|icons|cats)\//.test(url.pathname) || url.pathname.endsWith('.webmanifest')) {
    e.respondWith((async () => {
      const hit = await caches.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) (await caches.open(CACHE)).put(req, res.clone());
      return res;
    })());
  }
});

// Tapping a "your turn" notification brings the app back.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const win = all.find((c) => c.url.startsWith(self.registration.scope));
    if (win) return win.focus();
    return self.clients.openWindow(self.registration.scope);
  })());
});
