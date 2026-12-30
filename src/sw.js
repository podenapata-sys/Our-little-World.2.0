/* Service worker. FILES and VERSION are filled in at build time (see vite.config.ts). */
const FILES = self.__FILES__;
const CACHE = 'olw-' + self.__VERSION__;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('olw-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Only the app's own code is ever cached. Messages and files come from other origins and are left alone.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).catch(() => caches.match('./index.html', { cacheName: CACHE, ignoreVary: true })));
    return;
  }
  e.respondWith(caches.match(e.request, { cacheName: CACHE, ignoreSearch: true, ignoreVary: true }).then((hit) => hit ?? fetch(e.request)));
});

// The text is fixed. The server cannot read messages, so a push never carries any.
self.addEventListener('push', (e) => {
  e.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((windows) => {
      if (windows.some((w) => w.focused)) return;
      return self.registration.showNotification('Our Little World', {
        body: 'Someone sent you a message ❤️', icon: './icons/icon-192.png', badge: './icons/icon-192.png', tag: 'message',
      });
    }),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((windows) => (windows[0] ? windows[0].focus() : self.clients.openWindow('./#/chat'))),
  );
});
