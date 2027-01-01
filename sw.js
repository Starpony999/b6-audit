// Lets a phone install B6. This file does not save audit data.
// Same-origin files (the page, CSS, JavaScript, fonts, and pictures) are kept
// in the browser's Cache Storage and served straight from there, so a repeat
// visit does not download them again. Each served file is checked against the
// server in the background, so a new publish shows up on the next load.
// When the page itself changed on the server, the saved copies of the other
// files are cleared before they are used, so a new page never loads old
// JavaScript or CSS. Calls to the audit script and photo storage are a
// different site, and those are left alone.
// Do not reload the page when this worker takes over. Someone may be mid-audit.

var CACHE_NAME = "b6-static-v26";
// Pages whose change means a new publish. Compared by ETag / Last-Modified.
var SHELL_PATHS = ["/", "/index.html", "/bills/", "/bills/index.html", "/ziggis-quiz/", "/ziggis-quiz/index.html", "/faq.html"];

self.addEventListener("install", function () {
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key === CACHE_NAME) return null;
        return caches.delete(key);
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

function versionOf(response) {
  if (!response) return "";
  return response.headers.get("etag") || response.headers.get("last-modified") || "";
}

function cacheable(response) {
  return !!response && response.status === 200 && (response.type === "basic" || response.type === "default");
}

function isShell(url, request) {
  if (request.mode === "navigate") return true;
  var path = url.pathname;
  var scopePath = new URL(self.registration.scope).pathname;
  if (path.indexOf(scopePath) === 0) path = "/" + path.slice(scopePath.length);
  return SHELL_PATHS.indexOf(path) !== -1 || /\.html$/.test(path);
}

// Network first for pages. If the page changed since it was saved, drop the
// saved files so the new page fetches matching scripts and styles.
function handleShell(request) {
  return caches.open(CACHE_NAME).then(function (cache) {
    return cache.match(request, { ignoreSearch: false }).then(function (cached) {
      return fetch(request, { cache: "no-cache" }).then(function (fresh) {
        if (!cacheable(fresh)) return fresh;
        var changed = cached && versionOf(cached) && versionOf(fresh) && versionOf(cached) !== versionOf(fresh);
        var store = cache.put(request, fresh.clone());
        if (changed) {
          store = store.then(function () {
            return cache.keys().then(function (keys) {
              return Promise.all(keys.map(function (key) {
                var path = new URL(key.url).pathname;
                if (/\.html$/.test(path) || /\/$/.test(path)) return null;
                return cache.delete(key);
              }));
            });
          });
        }
        return store.then(function () { return fresh; });
      }).catch(function (err) {
        if (cached) return cached;
        throw err;
      });
    });
  });
}

// Stale-while-revalidate for scripts, styles, fonts, and pictures.
function handleAsset(event, request) {
  return caches.open(CACHE_NAME).then(function (cache) {
    return cache.match(request).then(function (cached) {
      var network = fetch(request, { cache: "no-cache" }).then(function (fresh) {
        if (cacheable(fresh)) return cache.put(request, fresh.clone()).then(function () { return fresh; });
        return fresh;
      });
      if (cached) {
        event.waitUntil(network.catch(function () {}));
        return cached;
      }
      return network;
    });
  });
}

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
  if (typeof caches === "undefined") {
    event.respondWith(fetch(request));
    return;
  }
  if (isShell(url, request)) {
    event.respondWith(handleShell(request));
    return;
  }
  event.respondWith(handleAsset(event, request));
});

self.addEventListener("push", function (event) {
  var data = {};
  if (event && event.data) {
    try {
      data = event.data.json() || {};
    } catch (err) {
      try { data = { body: event.data.text() }; } catch (e2) { data = {}; }
    }
  }
  var title = String(data.title || "B6 To-Do");
  var body = String(data.body || "You have an open To-Do that needs attention.");
  var targetUrl = String(data.url || "/#/my-todos");
  var tag = String(data.tag || "b6-todo");
  var tasks = [
    self.registration.showNotification(title, {
      body: body,
      icon: "/assets/icon-192.png",
      badge: "/assets/icon-192.png",
      tag: tag,
      data: { url: targetUrl, todoId: String(data.todoId || "") }
    })
  ];
  if (typeof data.badge === "number" && self.navigator) {
    try {
      if (data.badge > 0 && typeof self.navigator.setAppBadge === "function") {
        tasks.push(Promise.resolve(self.navigator.setAppBadge(data.badge)).catch(function () {}));
      } else if (data.badge <= 0 && typeof self.navigator.clearAppBadge === "function") {
        tasks.push(Promise.resolve(self.navigator.clearAppBadge()).catch(function () {}));
      }
    } catch (err) {}
  }
  event.waitUntil(Promise.all(tasks));
});

self.addEventListener("notificationclick", function (event) {
  if (event.notification) event.notification.close();
  var rawUrl = (event.notification && event.notification.data && event.notification.data.url) || "/#/my-todos";
  var target = new URL(rawUrl, self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        var client = list[i];
        if (!client || !client.url) continue;
        try {
          if (new URL(client.url).origin !== self.location.origin) continue;
        } catch (err) { continue; }
        if (typeof client.navigate === "function") {
          return client.navigate(target).then(function (c) {
            return c && c.focus ? c.focus() : undefined;
          }).catch(function () {
            return client.focus ? client.focus() : undefined;
          });
        }
        if (typeof client.focus === "function") return client.focus();
      }
      if (self.clients && typeof self.clients.openWindow === "function") {
        return self.clients.openWindow(target);
      }
      return undefined;
    })
  );
});
