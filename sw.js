const version = 'attune-web-2026-12-08-v5';
const base = new URL(self.registration.scope);
const vendor = new URL('vendor/', base).href;
const keyboardModel = new URL('assets/hi_rom_context.wmlm', base).href;
const entryAssets = new Map(['style.css', 'app.mjs'].map((file) => [
  new URL(file, base).href,
  new URL(`${file}?v=pink-story`, base).href,
]));
const essential = [
  './', './index.html', './controls.mjs', './language.mjs',
  './hinglish-model.mjs', './sensors.mjs', './assets/icon.png', './assets/inter.ttf',
  './assets/inter-bold.ttf', './manifest.webmanifest',
].map((file) => new URL(file, base).href);
essential.push(...entryAssets.values());
for (const [url, current] of [...entryAssets]) {
  entryAssets.set(`${url}?v=warm-gray`, current);
  entryAssets.set(`${url}?v=paper`, current);
}

const isModelAsset = (url) => url.startsWith(vendor) || url === keyboardModel;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(version);
    await cache.addAll(essential.map((url) => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(version);
    for (const name of await caches.keys()) {
      if (!name.startsWith('attune-web-') || name === version) continue;
      const previous = await caches.open(name);
      // Model files are unchanged in this release. Keep them available offline.
      for (const request of await previous.keys()) {
        if (!isModelAsset(request.url) || await cache.match(request)) continue;
        const saved = await previous.match(request);
        if (saved) await cache.put(request, saved).catch(() => {});
      }
      await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const heavyAsset = isModelAsset(request.url);
  const currentEntry = entryAssets.get(request.url);
  const allowed = request.method === 'GET' && request.url.startsWith(base.href) &&
    (request.mode === 'navigate' || essential.includes(request.url) || currentEntry || heavyAsset);
  if (!allowed) return;
  event.respondWith((async () => {
    const cache = await caches.open(version);
    if (heavyAsset) {
      const saved = await cache.match(request);
      if (saved) return saved;
    }
    try {
      const response = await fetch(request, heavyAsset ? undefined : { cache: 'no-cache' });
      if (response.ok && !response.redirected) await cache.put(request, response.clone()).catch(() => {});
      return response;
    } catch {
      return await cache.match(request) ??
        (currentEntry ? await cache.match(currentEntry) : null) ??
        (request.mode === 'navigate' ? await cache.match(new URL('./index.html', base)) : null) ??
        Response.error();
    }
  })());
});
