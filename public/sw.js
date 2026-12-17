const BASE = new URL('./', self.location.href);
const CACHE = 'gold-fx-shell-v5-' + BASE.pathname;
const SHELL = ['./', './style.css', './app.js?v=06-modes2', './manifest.webmanifest', './icon-192.png', './icon-512.png', './fonts/Vazirmatn-Regular.ttf', './fonts/Vazirmatn-Bold.ttf']
  .map(path => new URL(path, BASE).href);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => ['gold-fx-shell-v3-', 'gold-fx-shell-v4-'].some(prefix => key === prefix + BASE.pathname))
      .map(key => caches.delete(key))
  )));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== BASE.origin ||
      !url.pathname.startsWith(BASE.pathname) ||
      url.pathname.startsWith(new URL('./api/', BASE).pathname) ||
      (!SHELL.includes(url.href) && event.request.mode !== 'navigate')) return;
  event.respondWith(fetch(event.request).catch(async () =>
    (await caches.match(event.request.mode === 'navigate' ? BASE.href : url.href)) || Response.error()
  ));
});
