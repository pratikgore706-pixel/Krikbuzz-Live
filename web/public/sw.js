/* Keeps the app and the last scorecard on the phone, and shows wicket alerts. */
const APP = 'app-v1';
const DATA = 'data-v1';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(APP).then((c) => c.addAll(['/', '/manifest.webmanifest', '/icon.svg'])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== APP && k !== DATA).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

async function networkFirst(req, cacheName, key = req) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(key, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(key);
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (e.request.mode === 'navigate') return void e.respondWith(networkFirst(e.request, APP, '/'));
  // The full scorecard, and nothing that belongs to a signed-in fan.
  if (/^\/api\/matches(\/[\w-]+)?$/.test(url.pathname)) return void e.respondWith(networkFirst(e.request, DATA));
  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(APP).then((c) => c.put(e.request, copy)); }
      return res;
    })));
  }
});

self.addEventListener('push', (e) => {
  const d = e.data ? e.data.json() : { title: 'Wicket!' };
  e.waitUntil(self.registration.showNotification(d.title, { body: d.body, tag: d.tag, renotify: true, icon: '/icon-192.png', badge: '/icon-192.png', vibrate: [80, 40, 160], data: { url: d.url || '/m/demo' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = e.notification.data.url;
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((list) => {
    const open = list.find((c) => new URL(c.url).pathname === url);
    return open ? open.focus() : self.clients.openWindow(url);
  }));
});
