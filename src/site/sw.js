// Keeps a copy of the site so it opens instantly, and without a network,
// once it has been visited or added to the home screen.
//
// The build fills in VERSION and FILES. Each build ships a new sw.js, which
// the browser notices on the next visit: the new worker stores the new files
// and drops the old copy, so the page, its code and the pool always update
// together. Covers come from Bilibili's image servers and are left to the
// browser's own cache.
const VERSION = 'dev';
const FILES = [];
const CACHE = `old-bilibili-${VERSION}`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('old-bilibili-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE)
      .then((cache) => cache.match(request, { ignoreSearch: true }))
      .then((cached) => cached ?? fetch(request)),
  );
});
