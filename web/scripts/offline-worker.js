// Installs the complete game atomically so a new version never mixes old and new sprites.
const files = __FILES__;
const prefix = 'canghai-farm:' + self.registration.scope + ':';
const name = prefix + '__VERSION__';
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(name);
  // Audio keeps stable filenames. A new release must fetch the new bytes even when the HTTP cache is warm.
  await cache.addAll(files.map(file => new Request(file, {cache: 'reload'})));
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const entry of await caches.keys()) if (entry.startsWith(prefix) && entry !== name) await caches.delete(entry);
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(name);
    const key = event.request.mode === 'navigate' ? new URL('index.html',self.registration.scope).href : event.request;
    return await cache.match(key) || fetch(event.request);
  })());
});
