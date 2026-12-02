const CACHE = 'morsowanie-v1';
const SHELL = ['./','./index.html','./style.css','./app.js','./manifest.webmanifest','./icon.png','./icon-192.png'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('morsowanie-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.match('./index.html')));
    return;
  }
  if (SHELL.some(path => new URL(path, self.location.href).href === url.href)) {
    event.respondWith(caches.match(event.request).then(match => match || fetch(event.request)));
  }
});
