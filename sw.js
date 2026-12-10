/**
 * RichVine College — BursarIQ Service Worker
 * Offline-first app shell caching for Desktop, Tablet, iOS & Android PWAs
 */
const CACHE_NAME = 'richvine-pwa-v5-20261210';
const OFFLINE_URL = './index.html';

const PRE_CACHE = [
  './',
  './index.html',
  './login.html',
  './dashboard.html',
  './admin/index.html',
  './css/custom.css',
  './js/data.js',
  './js/app.js',
  './js/auth.js',
  './js/reports.js',
  './js/firebase-config.js',
  './js/pwa.js',
  './manifest.json',
  './assets/images/bursariq-logo.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/apple-touch-icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache =>
        Promise.allSettled(
          PRE_CACHE.map(u => cache.add(new Request(u, { cache: 'reload' })))
        )
      )
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  const isCodeOrDoc = request.mode === 'navigate' || /\.(html|js|css|json)$/i.test(url.pathname);
  const fetchTarget = isCodeOrDoc ? new Request(request.url, { cache: 'no-cache' }) : request;

  event.respondWith(
    fetch(fetchTarget)
      .then(response => {
        if (response && response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, clone));
        }
        return response;
      })
      .catch(() =>
        caches.match(request).then(cached => {
          if (cached) return cached;
          return caches.match(request, { ignoreSearch: true }).then(matched => {
            if (matched) return matched;
            if (request.mode === 'navigate') return caches.match(OFFLINE_URL);
            return undefined;
          });
        })
      )
  );
});
