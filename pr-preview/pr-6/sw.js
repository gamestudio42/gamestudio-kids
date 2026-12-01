// Service worker: guarda o app no aparelho para ele abrir e funcionar sem internet.
// Com internet, busca sempre a versão nova primeiro; sem internet, usa a cópia guardada.
// Fonts are same-origin files in this cache. Nothing is fetched from another site.
const VERSION = 'gsk-v8';
const FILES = [
  './',
  'index.html',
  'privacy.html',
  'css/style.css',
  'fonts/nunito-latin.woff2',
  'fonts/nunito-latin-ext.woff2',
  'js/data.js',
  'js/pixel-editor.js',
  'js/level-editor.js',
  'js/game.js',
  'js/tour.js',
  'js/qr.js',
  'js/app.js',
  'js/pwa.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-192.png',
  'icons/icon-maskable-512.png',
  'icons/icon-apple.png'
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('gsk-') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match('index.html'))),
  );
});
