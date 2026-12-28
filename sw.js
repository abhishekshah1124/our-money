// Keeps the app opening when there is no signal. The app files are fetched
// fresh whenever the phone is online and fall back to the saved copy otherwise.
// Requests to the Google Sheet are never cached.

const CACHE = 'our-money-v1';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/util.js', 'js/store.js', 'js/sync.js', 'js/shell.js', 'js/parts.js',
  'js/trans.js', 'js/form.js', 'js/stats.js', 'js/accounts.js', 'js/more.js',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 4000);
        const fresh = await fetch(req, { signal: ctrl.signal, cache: 'no-cache' });
        clearTimeout(timer);
        if (fresh.ok) cache.put(req, fresh.clone());
        return fresh;
      } catch (err) {
        const hit = (await cache.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' ? await cache.match('index.html') : null);
        if (hit) return hit;
        throw err;
      }
    })()
  );
});
