const CACHE_PREFIX = 'student-hub-spa-';
const CACHE_NAME = CACHE_PREFIX + 'v36';
const PRECACHE = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png',
  './css/shared.css',
  './css/dashboard.css',
  './css/attendance.css',
  './css/moodle.css',
  './css/materials.css',
  './css/results.css',
  './js/config.js',
  './js/api.js',
  './js/shared.js',
  './js/router.js',
  './js/app.js',
  './js/dashboard.js',
  './js/attendance.js',
  './js/moodle.js',
  './js/materials.js',
  './js/results.js',
  './vendor/jszip.min.js',
  './vendor/docx-preview.min.js',
  './vendor/pptxjs.umd.js'
];

// Known SPA routes — all resolve to index.html
const SPA_ROUTES = ['/', '/index.html', '/moodle/', '/moodle', '/attendance/', '/attendance', '/results/', '/results'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE_NAME).then(c => c.addAll(PRECACHE).catch(() => {}))
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

function cacheResponse(request, response) {
  if (response && response.status === 200) {
    const clone = response.clone();
    caches.open(CACHE_NAME).then(c => c.put(request, clone));
  }
  return response;
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);

  // Ignore cross-origin requests (Google Fonts, CDNs, external APIs, analytics)
  if (url.origin !== self.location.origin) return;

  // Never cache same-origin API or auth calls
  if (url.pathname.includes('/api/') || url.pathname.includes('/auth')) {
    return;
  }

  // SPA Navigation Fallback: serve index.html for all navigation requests to SPA routes (including subpath deployments)
  const isSpaRoute = SPA_ROUTES.some(r => url.pathname === r || (r !== '/' && url.pathname.endsWith(r)));
  if (e.request.mode === 'navigate' && (isSpaRoute || !url.pathname.includes('.'))) {
    e.respondWith(
      fetch(e.request)
        .then(res => cacheResponse(e.request, res))
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Network-First for JS, HTML, and CSS files to avoid stale cache
  if (e.request.mode === 'navigate' || url.pathname.endsWith('.js') || url.pathname.endsWith('.html') || url.pathname.endsWith('.css')) {
    e.respondWith(
      fetch(e.request)
        .then(res => cacheResponse(e.request, res))
        .catch(() => caches.match(e.request))
    );
    return;
  }

  // Cache-First for static media (images, fonts, svg, icons)
  e.respondWith(
    caches.match(e.request).then(cached => {
      if (cached) return cached;
      return fetch(e.request).then(res => cacheResponse(e.request, res));
    })
  );
});
