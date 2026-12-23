/* Service worker: offline shell, API cache fallback, map tile cache, push notifications. */
const VERSION = 'v2';
const SHELL = `shell-${VERSION}`;
const RUNTIME = `runtime-${VERSION}`;
const TILES = 'tiles-v2';
const MAX_TILES = 1500;

const PRECACHE = [
  '/', '/css/app.css', '/css/views-a.css', '/css/views-b.css', '/manifest.webmanifest',
  '/js/app.js', '/js/api.js', '/js/i18n.js', '/js/i18n-bg.js', '/js/i18n/bg-core.js', '/js/i18n/bg-a.js', '/js/i18n/bg-b.js',
  '/js/util.js', '/js/push.js', '/js/ui.js',
  '/js/views/auth.js', '/js/views/home.js', '/js/views/event.js', '/js/views/new-event.js', '/js/views/places.js',
  '/js/views/free.js', '/js/views/polls.js', '/js/views/money.js', '/js/views/crew.js', '/js/views/me.js',
  '/js/views/admin.js', '/js/views/install.js', '/js/views/inbox.js',
  '/vendor/preact-htm.js', '/vendor/icons.js', '/vendor/maplibre/maplibre-gl.mjs', '/vendor/maplibre/maplibre-gl-worker.mjs', '/vendor/maplibre/maplibre-gl.css',
  '/vendor/fonts/inter-latin.woff2', '/vendor/fonts/inter-cyrillic.woff2',
  '/icons/icon-192.png', '/icons/icon.svg', '/icons/badge-96.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL)
      .then((c) => Promise.all(PRECACHE.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => null))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = [SHELL, RUNTIME, TILES];
    for (const k of await caches.keys()) if (!keep.includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function networkFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (e) {
    const hit = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
    if (hit) return hit;
    if (req.mode === 'navigate') return (await caches.match('/')) || Response.error();
    throw e;
  }
}

async function cacheFirst(req, cacheName, limit) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') {
    cache.put(req, res.clone());
    if (limit) cache.keys().then((keys) => { if (keys.length > limit) for (const k of keys.slice(0, keys.length - limit)) cache.delete(k); });
  }
  return res;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.hostname === 'tiles.openfreemap.org') {
    // tiles, glyphs and sprites have versioned URLs -> cache-first; style/TileJSON -> network-first
    event.respondWith(/\.\w+$/.test(url.pathname) ? cacheFirst(req, TILES, MAX_TILES) : networkFirst(req, TILES));
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/api/stream' || url.pathname.startsWith('/cal/') || url.pathname.endsWith('/ics')) return;

  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(new Request('/'), SHELL));
    return;
  }
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(networkFirst(req, RUNTIME));
    return;
  }
  if (url.pathname.startsWith('/vendor/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(cacheFirst(req, SHELL));
    return;
  }
  event.respondWith(networkFirst(req, SHELL));
});

// ---------------- push ----------------
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: event.data?.text() || 'Tepeta' }; }
  const title = data.title || data.app || 'Tepeta';
  const options = {
    body: data.body || '',
    icon: data.icon || '/icons/icon-192.png',
    badge: data.badge || '/icons/badge-96.png',
    tag: data.tag,
    renotify: !!data.tag,
    data: { url: data.url || '/' },
    actions: (data.actions || []).slice(0, 2),
    vibrate: [80, 40, 80],
  };
  event.waitUntil((async () => {
    await self.registration.showNotification(title, options);
    try {
      const n = await self.registration.getNotifications();
      if (self.navigator.setAppBadge) await self.navigator.setAppBadge(n.length);
    } catch {}
    // Tell open tabs to refresh their data
    for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage({ type: 'push', url: options.data.url });
  })());
});

self.addEventListener('notificationclick', (event) => {
  const n = event.notification;
  const url = n.data?.url || '/';
  n.close();
  event.waitUntil((async () => {
    // Quick RSVP straight from the notification (Android / desktop)
    const m = event.action && event.action.match(/^rsvp-(going|maybe|no)$/);
    const evId = url.match(/#\/event\/(\d+)/)?.[1];
    if (m && evId) {
      try {
        const r = await fetch(`/api/events/${evId}/rsvp`, {
          method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: m[1] }),
        });
        if (r.ok) {
          const icons = { going: '✅', maybe: '🤔', no: '❌' };
          await self.registration.showNotification(`${icons[m[1]]} ${n.title.replace(/^\S+\s/, '')}`, {
            body: m[1] === 'going' ? 'See you there! / Ще се видим!' : 'Saved / Записано', tag: n.tag, icon: '/icons/icon-192.png', badge: '/icons/badge-96.png', data: { url },
          });
          return;
        }
      } catch {}
    }
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if (new URL(c.url).origin === self.location.origin) {
        await c.focus();
        c.postMessage({ type: 'navigate', url });
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil((async () => {
    try {
      const boot = await (await fetch('/api/bootstrap', { credentials: 'same-origin' })).json();
      const key = boot.vapidPublicKey;
      const pad = '='.repeat((4 - (key.length % 4)) % 4);
      const raw = atob((key + pad).replace(/-/g, '+').replace(/_/g, '/'));
      const sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, (c) => c.charCodeAt(0)) });
      await fetch('/api/push/subscribe', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subscription: sub.toJSON() }) });
    } catch {}
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});
