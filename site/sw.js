/* Keeps the app's own files on the device so it opens without a network. Patient data never passes through here. */
var NAME = 'ivc-clinic-2';
var FILES = ['./', 'index.html', 'styles.css', 'config.js', 'core.js', 'store.js', 'import.js', 'practice.js', 'app.js',
  'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'fonts/ah-latin.woff2', 'fonts/ah-latin-ext.woff2'];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(NAME).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys()
      .then(function (k) { return Promise.all(k.filter(function (n) { return n !== NAME; }).map(function (n) { return caches.delete(n); })); })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;

  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (cached) {
      /* Start a background network fetch to keep the cache fresh. */
      var net = fetch(req).then(function (res) {
        if (res.ok) caches.open(NAME).then(function (c) { c.put(req, res.clone()); });
        return res;
      }).catch(function () { return cached || caches.match('index.html'); });
      /* Serve from cache immediately; fall through to network if nothing cached yet. */
      return cached || net;
    })
  );
});
