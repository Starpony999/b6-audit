// Lets a phone install B6 Audits. This file does not save pages or audit data.
// Same-origin files (the page, CSS, and JavaScript) are loaded from the
// network every time, so a new publish shows up immediately. Calls to the
// audit script and photo storage are a different site, and those are left alone.
// Do not reload the page when this worker takes over. Someone may be mid-audit.

self.addEventListener("install", function () {
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        return caches.delete(key);
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (!request || request.method !== "GET") return;
  if (request.cache === "only-if-cached" && request.mode !== "same-origin") return;
  var url;
  try {
    url = new URL(request.url);
  } catch (err) {
    return;
  }
  if (url.origin !== self.location.origin) return;
  event.respondWith(fetch(request, { cache: "no-store" }));
});
