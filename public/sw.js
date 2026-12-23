'use strict';
/* Stellar Command v31 – offline cache statických souborů. */
const CACHE = 'stellar-command-v31';
const ASSETS = ['./', 'index.html', 'style.css', 'game.js', 'game-core.js',
  'data.json', 'manifest.webmanifest', 'icon.svg', 'icon-maskable.svg', '404.html'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  event.respondWith(fetch(event.request).then(response => {
    const copy = response.clone();
    caches.open(CACHE).then(cache => cache.put(event.request, copy)).catch(() => {});
    return response;
  }).catch(() => caches.match(event.request).then(cached => cached || caches.match('index.html'))));
});
