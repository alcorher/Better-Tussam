const CACHE_NAME = 'tussam-shell-v7';
const SHELL_FILES = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './bootstrap.js',
  './screens/home.html',
  './screens/buscar.html',
  './screens/mapa.html',
  './screens/avisos.html',
  './screens/favoritas.html',
  './screens/creditos.html',
  './screens/detalle.html',
  './manifest.webmanifest',
  './creditos.md',
  './icons/tussam.svg',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(SHELL_FILES)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('tussam-shell-') && key !== CACHE_NAME).map(key => caches.delete(key)))));
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.includes('/proxy/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then(response => {
      if (response.ok) caches.open(CACHE_NAME).then(cache => cache.put('./index.html', response.clone()));
      return response;
    }).catch(() => caches.match('./index.html')));
    return;
  }
  if (!/\.(html|css|js|svg|md|webmanifest)$/i.test(url.pathname)) return;
  event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
    if (response.ok) caches.open(CACHE_NAME).then(cache => cache.put(request, response.clone()));
    return response;
  })));
});
