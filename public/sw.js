'use strict';
/* Stellar Command v32.1 – offline cache; HTML/JS/CSS vždy network-first bez HTTP cache,
   aby po nasazení nové verze nikdy nezůstala viset stará. */
const CACHE = 'stellar-command-v32.1';
const ASSETS = ['./', 'index.html', 'style.css?v=32.1', 'game.js?v=32.1',
  'game-core.js?v=32.1', 'heroes-data.js?v=32.1', 'data.json', 'manifest.webmanifest',
  'icon.svg', 'icon-maskable.svg', '404.html'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE)
    .then(cache => Promise.all(ASSETS.map(url =>
      fetch(url, { cache: 'no-store' }).then(res => cache.put(url, res)))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  event.respondWith(fetch(event.request, { cache: 'no-store' }).then(response => {
    const copy = response.clone();
    caches.open(CACHE).then(cache => cache.put(event.request, copy)).catch(() => {});
    return response;
  }).catch(() => caches.match(event.request, { ignoreSearch: true })
    .then(cached => cached || caches.match('index.html'))));
});
