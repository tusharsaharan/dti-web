const version = 'attune-web-2026-12-08-v2';
const base = new URL(self.registration.scope);
const essential = [
  './', './index.html', './style.css', './app.mjs', './controls.mjs', './language.mjs',
  './hinglish-model.mjs', './sensors.mjs', './assets/icon.png', './assets/inter.ttf',
  './assets/inter-bold.ttf', './manifest.webmanifest',
].map((file) => new URL(file, base).href);

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(version).then((cache) => cache.addAll(essential)));
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('attune-web-') && name !== version) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const allowed = request.method === 'GET' && request.url.startsWith(base.href) &&
    (request.mode === 'navigate' || essential.includes(request.url) ||
      request.url.startsWith(new URL('vendor/', base).href) ||
      request.url === new URL('assets/hi_rom_context.wmlm', base).href);
  if (!allowed) return;
  event.respondWith((async () => {
    const cache = await caches.open(version);
    const heavyAsset = request.url.includes('/vendor/') || request.url.endsWith('.wmlm');
    if (heavyAsset) {
      const saved = await cache.match(request);
      if (saved) return saved;
    }
    try {
      const response = await fetch(request);
      if (response.ok && !response.redirected) await cache.put(request, response.clone()).catch(() => {});
      return response;
    } catch {
      return await cache.match(request) ??
        (request.mode === 'navigate' ? await cache.match(new URL('./index.html', base)) : null) ??
        Response.error();
    }
  })());
});
