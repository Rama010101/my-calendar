const CACHE_NAME = 'calendar-cache-v2';
const urlsToCache = [
  '/',
  '/index.html',
  '/style.css',
  '/app.js',
  '/manifest.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(urlsToCache))
  );
});

self.addEventListener('fetch', (event) => {
  event.respondWith(
    caches.match(event.request).then((response) => response || fetch(event.request))
  );
});

// --- ОБРАБОТКА PUSH-УВЕДОМЛЕНИЙ ---
self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : { title: 'Календарь', body: 'Новое уведомление' };
  const options = {
    body: data.body,
    icon: 'https://cdn-icons-png.flaticon.com/512/2693/2693507.png',
    badge: 'https://cdn-icons-png.flaticon.com/512/2693/2693507.png'
  };
  event.waitUntil(self.registration.showNotification(data.title, options));
});