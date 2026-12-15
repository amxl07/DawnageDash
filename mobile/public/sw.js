/*
 * Dawnage web app shell (W1.9). Lets the installed app open with no signal after one online visit, so
 * the gym-ready pack, drafts and the outbox work offline as on the phone.
 * - Pages: network first; offline, the cached shell (index.html). The app routes on the client.
 * - This build's files (/_expo/static, /assets, icons): cache first. Their names change when their
 *   content does, so they never go stale; the list and the cache name are stamped in at build time
 *   (scripts/web-postbuild.mjs), and a new deploy deletes the previous cache.
 * - Nothing cross-origin (Supabase, Sentry) and nothing but GET is ever touched or cached.
 */
const BUILD = '__DAWNAGE_BUILD__';
const PRECACHE = [/* __DAWNAGE_PRECACHE__ */];
const CACHE = `dawnage-${BUILD}`;
const SHELL = '/index.html';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll([SHELL, ...PRECACHE]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('dawnage-') && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

const isBuildFile = (path) => path.startsWith('/_expo/static/') || path.startsWith('/assets/') || path.startsWith('/icons/');

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(SHELL, copy));
          }
          return response;
        })
        .catch(() => caches.match(SHELL).then((shell) => shell || Response.error())),
    );
    return;
  }

  if (isBuildFile(url.pathname)) {
    event.respondWith(
      caches.match(request).then((hit) => hit || fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })),
    );
  }
});
