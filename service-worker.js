const APP_CACHE = 'noel-sca-app-v28-offline-count';
const RUNTIME_CACHE = 'noel-sca-runtime-v28-offline-count';
const OWN_CACHE = /^noel-sca-(?:app|runtime)-v(\d+)(?:-[a-z0-9-]+)?$/;
const cacheVersion = key => Number(OWN_CACHE.exec(key)?.[1]);

const APP_SHELL_FILES = [
  './',
  './index.html',
  './offline.html',
  './manifest.json',
  './aroma-literature-data.js',
  './food-aroma-data.js',
  './food-aroma.css',
  './flavor-evidence.js',
  './p0-model.js',
  './record-model.js',
  './assessment-context-model.js',
  './assessment-context-ui.js',
  './assessment-context.css',
  './record-ui.js',
  './draft-store.js',
  './quick-entry.js',
  './quick-entry.css',
  './storage-status.js',
  './storage-status.css',
  './archive-reference.js',
  './archive-search.js',
  './archive-reference-ui.js',
  './archive-reference.css',
  './import-guard.js',
  './backup-merge.js',
  './p0-production.js',
  './compare-search-model.js',
  './history-tools.js',
  './preference-search-model.js',
  './history-tools.css',
  './report-profiles-model.js',
  './report-profiles.js',
  './report-profiles.css',
  './extras.js',
  './theme.js',
  './team.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/header-logo.png'
];

const scope = self.registration.scope;
const shellURLs = new Set(APP_SHELL_FILES.map(file => new URL(file, scope).href));
const offlineURL = new URL('./offline.html', scope).href;
const scriptType = /^(?:application|text)\/(?:x-)?(?:java|ecma)script$/i;
const cssType = /^text\/css$/i;
const fontType = /^(?:font\/woff2?|application\/(?:x-)?font-woff2?|application\/octet-stream)$/i;
const contentType = response => (response.headers.get('Content-Type') || '').split(';')[0].trim();

function shellType(url) {
  if (url.endsWith('.js')) return scriptType;
  if (url.endsWith('.css')) return cssType;
  if (url.endsWith('.png')) return /^image\/png$/i;
  if (url.endsWith('.json')) return /^application\/(?:manifest\+)?json$/i;
  return /^text\/html$/i;
}

function cdnType(url) {
  switch (url.origin) {
    case 'https://cdn.jsdelivr.net':
      if (url.search) return null;
      if (/^\/npm\/(?:chart\.js@4\.4\.3\/dist\/chart\.umd\.min\.js|html2canvas@1\.4\.1\/dist\/html2canvas\.min\.js|xlsx@0\.18\.5\/dist\/xlsx\.full\.min\.js|sortablejs@1\.15\.0\/Sortable\.min\.js)$/.test(url.pathname)) return scriptType;
      if (['/npm/tailwindcss@2.2.19/dist/tailwind.min.css', '/npm/@fortawesome/fontawesome-free@6.5.2/css/all.min.css'].includes(url.pathname)) return cssType;
      if (/^\/npm\/@fortawesome\/fontawesome-free@6\.5\.2\/webfonts\/fa-[\w-]+\.woff2?$/.test(url.pathname)) return fontType;
      break;
    case 'https://fonts.googleapis.com':
      if (url.pathname === '/css2' && url.search === '?family=Noto+Sans+KR:wght@300;400;500;700&display=swap') return cssType;
      break;
    case 'https://fonts.gstatic.com':
      if (!url.search && /^\/s\/notosanskr\/[\w./-]+\.woff2?$/.test(url.pathname)) return fontType;
      break;
    case 'https://www.gstatic.com':
      if (!url.search && /^\/firebasejs\/9\.22\.2\/firebase-[\w-]+\.js$/.test(url.pathname)) return scriptType;
      break;
  }
  return null;
}

function reusableCDN(response, request, type) {
  return response?.status === 200 && (response.type === 'basic' || response.type === 'cors') &&
    !response.redirected && response.url === request.url && type.test(contentType(response)) &&
    !/\bno-store\b/i.test(response.headers.get('Cache-Control') || '');
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(APP_CACHE);
    try {
      await cache.addAll([...shellURLs].map(url => new Request(url, { mode: 'same-origin', cache: 'reload', redirect: 'error' })));
      for (const url of shellURLs) {
        const response = await cache.match(url);
        if (response?.status !== 200 || !shellType(url).test(contentType(response))) {
          throw new Error(`Invalid app shell resource: ${url}`);
        }
      }
    } catch (error) {
      await caches.delete(APP_CACHE);
      throw error;
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter(key => cacheVersion(key) < cacheVersion(APP_CACHE));
    const runtime = await caches.open(RUNTIME_CACHE);
    // Preserve previously loaded CDN assets without keeping arbitrary old responses.
    for (const key of old.filter(key => key.startsWith('noel-sca-runtime-v')).sort((a, b) => cacheVersion(b) - cacheVersion(a))) {
      const previous = await caches.open(key);
      for (const request of await previous.keys()) {
        const type = cdnType(new URL(request.url));
        if (!type || await runtime.match(request)) continue;
        const cached = await previous.match(request);
        if (reusableCDN(cached, request, type)) await runtime.put(request, cached).catch(() => {});
      }
    }
    await Promise.all(old.map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  // Includes online-only farm archive/catalog reads; never use cached data for them.
  if (request.method !== 'GET' || request.cache === 'no-store') return;
  const url = new URL(request.url);
  const isShell = shellURLs.has(url.href);
  const type = cdnType(url);
  if (!isShell && !type) return;

  event.respondWith((async () => {
    const cache = await caches.open(isShell ? APP_CACHE : RUNTIME_CACHE);
    if (isShell) {
      const installed = await cache.match(request);
      if (installed) return installed;
    }
    try {
      const networkResponse = await fetch(request);
      if (!isShell && reusableCDN(networkResponse, request, type)) {
        await cache.put(request, networkResponse.clone()).catch(() => {});
      }
      return networkResponse;
    } catch (_) {
      const fallback = !isShell ? await cache.match(request)
        : request.mode === 'navigate' ? await cache.match(offlineURL) : null;
      if (fallback) return fallback;
      return new Response('Network error', { status: 503, statusText: 'Service Unavailable' });
    }
  })());
});
