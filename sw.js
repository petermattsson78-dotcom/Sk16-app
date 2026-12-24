// Offline-stöd för hela appen (startsida + alla delar). Höj versionsnumret vid ny version.
const CACHE = "start-v31";
const PREFIX = "start-";
const SUB = ["protokoll", "service", "egenkontroll", "forsyn"];
const SUBFILES = ["", "index.html", "app.js", "kontroller.js", "hem.js", "icon-192.png"];
const FILES = ["./", "./index.html", "./start.js", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./logo-vit.png", "./apple-touch-icon.png", "./preview.js", "./pdf.worker.js", "./skyddsrum-register.json", "./fonts/nunito-latin-400-normal.woff2", "./fonts/nunito-latin-600-normal.woff2", "./fonts/nunito-latin-700-normal.woff2", "./fonts/nunito-latin-800-normal.woff2"]
  .concat(SUB.reduce((a, d) => a.concat(SUBFILES.map((f) => "./" + d + "/" + f)), []));

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then((cache) =>
      cache.match(req, { ignoreSearch: true }).then((hit) => {
        const net = fetch(req).then((res) => { if (res && res.ok) cache.put(req, res.clone()); return res; }).catch(() => hit);
        return hit || net;
      })
    )
  );
});
