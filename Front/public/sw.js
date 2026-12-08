// Makes the site installable as an app. Network first, always: every page and call goes to the network as
// usual; only when there is no connection does a page fall back to the last copy of the app we saw.
const SHELL = 'shell-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(SHELL).then((cache) => cache.put('shell', copy));
        return response;
      })
      .catch(() => caches.match('shell').then((cached) => cached || Response.error()))
  );
});
