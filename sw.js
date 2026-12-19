// Service worker: serves the app shell from cache so the app works offline in the gym.
// Bump CACHE on every release; the new version is fetched in the background and used on the next start.
// All network requests bypass the HTTP cache (iOS kept serving old files from it), so updates arrive reliably.
const CACHE = 'training-v32';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/app.js',
  './js/model.js',
  './js/db.js',
  './js/timer.js',
  './js/photos.js',
  './js/log.js',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  // no-store: the app's update check, which must see the server's files, not the cache
  if (req.method !== 'GET' || req.cache === 'no-store' || new URL(req.url).origin !== self.location.origin) return;
  const key = req.mode === 'navigate' ? './index.html' : req;
  const work = caches.open(CACHE).then(async (cache) => {
    const cached = await cache.match(key, { ignoreSearch: true });
    const update = fetch(req.mode === 'navigate' ? './index.html' : req.url, { cache: 'no-cache' })
      .then(async (res) => {
        if (res.ok) await cache.put(key, res.clone());
        return res;
      })
      .catch(() => cached);
    return { cached, update };
  });
  event.respondWith(work.then(({ cached, update }) => cached || update));
  // keep the worker alive until the background refresh is stored; iOS stops idle workers quickly
  event.waitUntil(work.then(({ update }) => update));
});
