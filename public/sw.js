// The first prototype installed a cache-first service worker, which would keep serving the old
// build to any headset that visited before. This replacement clears those caches, unregisters
// itself and reloads open pages so everyone gets the current game from the network.
self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
      await self.registration.unregister();
      const clients = await self.clients.matchAll({ type: "window" });
      for (const client of clients) client.navigate(client.url);
    })()
  );
});
