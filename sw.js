/* Offline shell cache scoped to the app directory (works on GitHub Pages subpaths). */
const CACHE_NAME = "ghalamyar-pwa-v20";
const APP_BASE = new URL("./", self.registration.scope);
const INDEX_URL = new URL("index.html", APP_BASE).href;
const CORE_ASSETS = [
  "",
  "index.html",
  "manifest.json",
  "app.js",
  "app.js?v=15",
  "api-client.js",
  "api-client.js?v=2",
  "api-integration.js",
  "api-integration.js?v=8",
  "polish.css",
  "polish.css?v=12",
  "icon.svg",
  "icons/icon-192.png",
  "icons/local-icons.js",
  "icons/icon-512.png",
].map((path) => new URL(path || "./", APP_BASE).href);

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(CORE_ASSETS);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith("ghalamyar-") && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const requestUrl = new URL(request.url);
  if (
    requestUrl.origin !== self.location.origin ||
    !requestUrl.pathname.startsWith(new URL(APP_BASE).pathname)
  )
    return;
  if (requestUrl.pathname.includes("/api/")) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;

      try {
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        return response;
      } catch (error) {
        if (request.mode === "navigate") {
          const fallback = await cache.match(INDEX_URL);
          if (fallback) return fallback;
        }
        throw error;
      }
    })(),
  );
});
