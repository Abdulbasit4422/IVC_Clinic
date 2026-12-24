/* Keeps the app's own files on the device so it opens without a network. Patient data never passes through here. */
var NAME = 'ivc-clinic-1';
var FILES = ['./', 'index.html', 'styles.css', 'config.js', 'core.js', 'store.js', 'import.js', 'practice.js', 'app.js', 'manifest.webmanifest', 'icons/icon.svg', 'fonts/ah-latin.woff2'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(NAME).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (k) { return Promise.all(k.filter(function (n) { return n !== NAME; }).map(function (n) { return caches.delete(n); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // Newest version first; the saved copy if there is no network within 4 seconds.
  e.respondWith(caches.open(NAME).then(function (c) {
    var net = fetch(e.request).then(function (r) { if (r.ok) c.put(e.request, r.clone()); return r; });
    var wait = new Promise(function (res) { setTimeout(res, 4000); });
    return Promise.race([net, wait]).catch(function () {}).then(function (r) { return r || c.match(e.request, { ignoreSearch: true }).then(function (m) { return m || net; }); });
  }));
});
