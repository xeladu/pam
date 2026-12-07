"use strict";

const CACHE_NAME = "pam-shell-v1";
const SHELL_FILES = [
  "./index.html",
  "./app.js",
  "./stations.js",
  "./manifest.webmanifest",
  "./icon.svg",
];
const SHELL_URLS = new Set(
  SHELL_FILES.map((file) => new URL(file, self.registration.scope).href),
);
const INDEX_URL = new URL("./index.html", self.registration.scope).href;

self.addEventListener("install", (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(CACHE_NAME).then((cache) =>
        cache.addAll(
          [...SHELL_URLS].map((url) => new Request(url, { cache: "reload" })),
        ),
      ),
      self.skipWaiting(),
    ]),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    Promise.all([
      caches.keys().then((cacheNames) =>
        Promise.all(
          cacheNames
            .filter((cacheName) => cacheName.startsWith("pam-shell-") && cacheName !== CACHE_NAME)
            .map((cacheName) => caches.delete(cacheName)),
        ),
      ),
      self.clients.claim(),
    ]),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          if (response.ok) {
            await caches.open(CACHE_NAME).then((cache) =>
              cache.put(INDEX_URL, response.clone()),
            );
          }
          return response;
        })
        .catch(() => caches.match(INDEX_URL)),
    );
    return;
  }

  if (!SHELL_URLS.has(request.url)) {
    return;
  }

  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }
      return fetch(request).then(async (response) => {
        if (response.ok) {
          await caches.open(CACHE_NAME).then((cache) =>
            cache.put(request, response.clone()),
          );
        }
        return response;
      });
    }),
  );
});
