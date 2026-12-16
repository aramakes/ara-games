// ARA Games hub — offline spike service worker. Evaluation code for docs/offline-spike-report.md;
// not a product commitment yet. Registered from src/main.ts on the public site only (never under
// `npm run dev`: the dev server answers /sw.js with a worker that removes itself, because a game's
// worker can linger on the same localhost address — see the clearOldServiceWorker plugin).
//
// Chosen strategy (the spike compared three — see the report):
//   stale-while-revalidate for same-origin files, with two deliberate exceptions:
//     - page navigations are NETWORK-FIRST: the hub page is never stale while online, and the
//       cache is only the offline fallback;
//     - games.json / links.json are NETWORK-FIRST for the same reason (main.ts already fetches
//       them with cache: 'no-cache', so this just honours what the page asks for).
//   Everything else (hashed JS/CSS, SVGs, the webp, icons) is stale-while-revalidate: serve what
//   is cached now, refresh the cache in the background.
// Update policy: skipWaiting + clients.claim, so a new deploy's worker takes over on the very
// next load instead of waiting behind open tabs; caches from older workers are dropped on activate.
// Scope: registered from the hub's own folder (/ara-games/ on GitHub Pages), so it only ever
// controls the hub. Games live in their own repos and keep their own workers (ARA World already
// ships one); this worker never intercepts them.
//
// The shared player record (IndexedDB "ara-games", store "kv", key "player") lives outside Cache
// Storage, so no caching strategy here can clobber it — see the report's audit section.

const CACHE = 'ara-games-hub-v1';

self.addEventListener('install', () => {
  // Never sit "waiting" behind an open tab: a new deploy should win on the next load.
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key !== CACHE) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

// Navigations and the two JSON files are stored under one canonical key each, so '/' and
// '/index.html' share a single offline fallback and query strings never split the cache.
const cacheKey = (req) =>
  req.mode === 'navigate' ? new URL('index.html', self.location).href : req.url;

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const fresh = await fetch(req);
    if (fresh.ok) await cache.put(cacheKey(req), fresh.clone());
    return fresh;
  } catch {
    const hit = await cache.match(cacheKey(req));
    return hit ?? Response.error();
  }
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(cacheKey(req));
  const refreshing = fetch(req)
    .then(async (fresh) => {
      if (fresh.ok) await cache.put(cacheKey(req), fresh.clone());
      return fresh;
    })
    .catch(() => null);
  // Cache hit now, network refresh in the background; first visit (no hit) waits for the network.
  return hit ?? (await refreshing) ?? Response.error();
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Google Fonts & co: leave to the browser cache
  if (url.pathname.endsWith('/sw.js')) return; // never intercept the worker itself

  event.respondWith(
    req.mode === 'navigate' || url.pathname.endsWith('.json')
      ? networkFirst(req)
      : staleWhileRevalidate(req),
  );
});