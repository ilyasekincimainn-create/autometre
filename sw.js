// sw.js — Service Worker for AutoMate Pro
const CACHE_NAME = 'automate-pro-v1';
const ASSETS = [
  'index.html',
  'css/style.css',
  'css/animations.css',
  'js/app.js',
  'js/storage.js',
  'js/gps.js',
  'js/fuel.js',
  'js/fuelEngine.js',
  'js/maintenance.js',
  'js/vehicle.js',
  'js/charts.js',
  'manifest.json'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS).catch(() => {});
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((k) => {
          if (k !== CACHE_NAME) {
            return caches.delete(k);
          }
        })
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  // Pass-through for non-GET requests or map tiles
  if (e.request.method !== 'GET' || e.request.url.includes('tile.openstreetmap.org')) {
    return;
  }
  e.respondWith(
    caches.match(e.request).then((cached) => {
      return cached || fetch(e.request).catch(() => {});
    })
  );
});

// En önemli kısım: Bildirim olaylarını yakalama ve yönetme
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    clients.matchAll({ type: 'window' }).then((clientsArr) => {
      if (clientsArr.length > 0) {
        clientsArr[0].focus();
      } else {
        clients.openWindow('index.html');
      }
    })
  );
});
