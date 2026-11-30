const CACHE = 'gold-fx-shell-v2-fa-btc';
const SHELL = ['/', '/style.css', '/app.js', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith('gold-fx-shell-') && key !== CACHE).map(key => caches.delete(key))
  )));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/') ||
      (!SHELL.includes(url.pathname) && event.request.mode !== 'navigate')) return;
  event.respondWith(fetch(event.request).catch(async () =>
    (await caches.match(event.request.mode === 'navigate' ? '/' : url.pathname)) || Response.error()
  ));
});

