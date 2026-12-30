/* global self, clients, caches */
const shellCache = 'lifeatlas-shell-v1';
const assetsCache = 'lifeatlas-static-v1';
const offlinePage = '/pwa/offline.html';
const shell = [offlinePage, '/pwa/offline.css', '/icon.svg', '/pwa/icon-192.png', '/pwa/icon-512.png', '/pwa/maskable-512.png', '/pwa/apple-touch.png'];
const navigationPaths = new Set(['/', '/atlas', '/login']);
const fingerprintedAsset = /^\/_next\/static\/(?:chunks|media)\/[^?]+\.(?:js|css|woff2)$/;
const isPrivate = response => /(?:no-store|private)/i.test(response.headers.get('cache-control') ?? '');

self.addEventListener('install', event => {
  event.waitUntil(precache());
});

async function precache() {
  const cache = await caches.open(shellCache);
  const assets = await Promise.all(shell.map(async path => {
    const response = await fetch(new Request(path, { cache: 'reload', credentials: 'omit', redirect: 'error' }));
    if (!response.ok || isPrivate(response)) throw new Error('Offline shell asset unavailable');
    return [path, response];
  }));
  await Promise.all(assets.map(([path, response]) => cache.put(path, response)));
}

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key =>
      /^(lifeatlas-shell-|lifeatlas-static-)/.test(key) && key !== shellCache && key !== assetsCache,
    ).map(key => caches.delete(key)));
    await clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type === 'LIFEATLAS_ACTIVATE') event.waitUntil(self.skipWaiting());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('authorization') || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' && navigationPaths.has(url.pathname)) {
    event.respondWith(fetch(request).catch(async () =>
      await (await caches.open(shellCache)).match(offlinePage) ?? Response.error()));
    return;
  }
  if (url.search) return;
  if (shell.includes(url.pathname)) {
    event.respondWith((async () => await (await caches.open(shellCache)).match(url.pathname) ?? fetch(request))());
  } else if (fingerprintedAsset.test(url.pathname)) {
    event.respondWith(staticAsset(request));
  }
});

async function staticAsset(request) {
  const cache = await caches.open(assetsCache);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(new Request(request, { credentials: 'omit', redirect: 'error' }));
  const type = response.headers.get('content-type') ?? '';
  if (response.status === 200 && !isPrivate(response) && /max-age=\d+.*immutable/i.test(response.headers.get('cache-control') ?? '') &&
      /^(?:text\/(?:css|javascript)|application\/(?:x-)?javascript|font\/woff2)/.test(type)) {
    try {
      await cache.put(request, response.clone());
      const entries = await cache.keys();
      await Promise.all(entries.slice(0, Math.max(0, entries.length - 72)).map(key => cache.delete(key)));
    } catch { /* A full Cache Storage must not prevent loading the page. */ }
  }
  return response;
}
