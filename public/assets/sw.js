/* Gambit101 service worker — offline lessons + installable PWA.
   Lives under assets/, so the host must send
   "Service-Worker-Allowed: /" for this file (see vercel.json /
   Cloudflare _headers) for it to control the whole site.
   Bump CACHE_VERSION when the precache list changes; page HTML is
   network-first, so content updates land without a version bump.

   The deployed page is a loader that fetches the real page in
   versioned parts (parts/part-XX.txt?v=<hash>). On install we
   fetch the loader, read its part count/version, and precache
   every part, so install-then-offline works on the first visit
   instead of only after the worker controls a later load. On a
   single-file build (preview / Cloudflare bundle) the loader has
   no parts and this is a graceful no-op. */
"use strict";

var CACHE_VERSION = "gambit101-v2";
var RUNTIME_CACHE = "gambit101-runtime-v1";
var ROOT = new URL("../", self.location.href).href;

var PRECACHE = [
  ROOT,
  ROOT + "assets/manifest.webmanifest",
  ROOT + "assets/gambit-general.webp",
  ROOT + "assets/favicon.png",
  ROOT + "assets/apple-touch-icon.png",
  ROOT + "assets/icon-192.png",
  ROOT + "assets/icon-512.png",
  ROOT + "assets/icon-maskable-512.png"
];

/* Parse the loader: var parts=[], n=63, done=0; and
   fetch('parts/part-'+...+'.txt?v=HASH'). Returns {count, version}
   or null when this is not a parts loader. */
function parseLoader(text) {
  if (!text || text.indexOf("parts/part-") === -1) return null;
  var n = /var parts=\[\], n=(\d+)/.exec(text) ||
          /\bn=(\d+), done=0/.exec(text);
  var v = /\.txt\?v=([A-Za-z0-9_-]+)/.exec(text);
  if (!n || !v) return null;
  var count = parseInt(n[1], 10);
  if (!count || count > 500) return null;
  return { count: count, version: v[1] };
}
function partUrl(i, version) {
  return ROOT + "parts/part-" + (i < 10 ? "0" : "") + i +
    ".txt?v=" + version;
}
function isPartUrl(url) {
  return url.pathname.indexOf("/parts/part-") !== -1;
}
function isApiUrl(url) {
  return url.pathname.indexOf("/api/") !== -1;
}
/* Drop cached parts from other loader versions and any /api/
   responses that older workers may have stored. */
function pruneCache(cache, keepVersion) {
  return cache.keys().then(function (reqs) {
    return Promise.all(reqs.map(function (req) {
      var url = new URL(req.url);
      if (isApiUrl(url)) return cache.delete(req);
      if (isPartUrl(url) && keepVersion &&
          url.search !== "?v=" + keepVersion)
        return cache.delete(req);
    }));
  }).catch(function () { /* pruning must never break the worker */ });
}
function precacheParts(cache) {
  return fetch(ROOT, { cache: "reload" }).then(function (res) {
    if (!res.ok) return null;
    var copy = res.clone();
    return res.text().then(function (text) {
      cache.put(ROOT, copy);
      var loader = parseLoader(text);
      if (!loader) return null;
      var jobs = [];
      for (var i = 0; i < loader.count; i++) {
        (function (url) {
          jobs.push(fetch(url, { cache: "reload" }).then(function (r) {
            if (r.ok) return cache.put(url, r);
          }).catch(function () { /* one part must not block install */ }));
        })(partUrl(i, loader.version));
      }
      return Promise.all(jobs).then(function () {
        return pruneCache(cache, loader.version);
      });
    });
  }).catch(function () { /* offline install: shell precache still tried */ });
}

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE_VERSION).then(function (cache) {
      /* cache:"reload" so a fresh deploy never precaches a stale shell */
      var shell = Promise.all(PRECACHE.map(function (url) {
        return fetch(url, { cache: "reload" }).then(function (res) {
          if (res.ok) return cache.put(url, res);
        }).catch(function () { /* one missing asset must not block install */ });
      }));
      return shell.then(function () { return precacheParts(cache); });
    })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key !== CACHE_VERSION && key !== RUNTIME_CACHE) {
          return caches.delete(key);
        }
      }));
    }).then(function () {
      return Promise.all([CACHE_VERSION, RUNTIME_CACHE].map(
        function (name) {
          return caches.open(name).then(function (cache) {
            return pruneCache(cache, null);
          });
        }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("message", function (event) {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return; /* visit counting, feedback: straight to network */

  var url = new URL(req.url);

  /* API responses (games proxy etc.) are never cached: a stale
     games list is a bug, and the proxy already sends no-store. */
  if (isApiUrl(url)) return;

  /* Page loads: freshest HTML when online, cached shell when offline.
     Deep links (?lesson=...) fall back to the cached root page. */
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).then(function (res) {
        if (res.ok) {
          var copy = res.clone();
          caches.open(CACHE_VERSION).then(function (cache) {
            cache.put(ROOT, copy);
          });
        }
        return res;
      }).catch(function () {
        return caches.match(ROOT, { ignoreSearch: true });
      })
    );
    return;
  }

  /* Stockfish engine (~1.8 MB wasm): cache-first once the Analyzer
     has fetched it, so offline analysis works without bloating install. */
  if (url.origin === self.location.origin &&
      url.pathname.indexOf("/assets/engine/") !== -1) {
    event.respondWith(cacheFirst(req, RUNTIME_CACHE));
    return;
  }

  /* Google Fonts: cache-first (versioned URLs, opaque responses ok). */
  if (url.hostname === "fonts.googleapis.com" ||
      url.hostname === "fonts.gstatic.com") {
    event.respondWith(cacheFirst(req, RUNTIME_CACHE));
    return;
  }

  /* Everything else same-origin (loader parts, icons, artwork):
     serve cache fast, refresh in the background. Cross-origin API
     calls (Lichess / Chess.com games) are left to the network. */
  if (url.origin === self.location.origin) {
    event.respondWith(staleWhileRevalidate(req));
  }
});

function cacheFirst(req, cacheName) {
  return caches.open(cacheName).then(function (cache) {
    return cache.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res.ok || res.type === "opaque") cache.put(req, res.clone());
        return res;
      });
    });
  });
}

function staleWhileRevalidate(req) {
  return caches.open(CACHE_VERSION).then(function (cache) {
    return cache.match(req).then(function (hit) {
      var network = fetch(req).then(function (res) {
        if (res.ok) {
          cache.put(req, res.clone());
          /* A part from a new loader version supersedes every
             older version's parts still sitting in the cache. */
          var url = new URL(req.url);
          if (isPartUrl(url)) {
            var v = /[?&]v=([A-Za-z0-9_-]+)/.exec(url.search);
            if (v) pruneCache(cache, v[1]);
          }
        }
        return res;
      }).catch(function () { return hit; });
      return hit || network;
    });
  });
}
