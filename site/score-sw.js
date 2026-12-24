/* Offline copy of the scoring app (score.html) for the table tablets. Scope /score only: no other page
   of the site is touched. Network first, so a new version is used as soon as there is a connection;
   without one, or when it is too slow, the last copy saved on the device opens. Scores never go through
   here: the calls to the live function are left alone, and score.js queues them. */
var CACHE = "score-v1", WAIT = 3500;
var FILES = ["score.html", "score.js", "data/data.js", "assets/live-core.js", "assets/gamesheet-template.js", "assets/gamesheet-view.js",
  "assets/gamesheet.css", "assets/icons.css", "assets/fonts.css", "assets/gamesheet/calcup.jpg", "assets/gamesheet/calheat.png"];
var slowUntil = 0; // after one timeout, the other files of the page come from the device at once

self.addEventListener("install", function (e) {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES.map(function (f) { return new Request(f, { cache: "reload" }); })); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return /^score-/.test(k) && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var r = e.request, u = new URL(r.url), own = u.origin === self.location.origin;
  if (r.method !== "GET" || (own && u.pathname.indexOf("/.netlify/") === 0)) return;
  if (!own && !/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) return;
  var page = r.mode === "navigate", key = page ? "score.html" : r;
  e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(key, { ignoreSearch: own }).then(function (hit) {
      var net = fetch(r).then(function (res) {
        if (res.ok || res.type === "opaque") { c.put(key, res.clone()).catch(function () {}); return res; }
        return hit && res.status >= 500 ? hit : res;
      });
      if (!hit) return net;
      if (Date.now() < slowUntil) { net.catch(function () {}); return hit; }
      var late = new Promise(function (ok) { setTimeout(function () { ok(null); }, WAIT); });
      return Promise.race([net, late]).then(function (res) { if (res) return res; slowUntil = Date.now() + 10000; return hit; }, function () { return hit; });
    });
  }));
});
