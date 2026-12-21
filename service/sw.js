// Offline-stöd: allt som behövs läggs i cachen vid första besöket.
// Höj versionsnumret när du laddar upp en ny version av appen.
const CACHE = "sk16service-v15";
const PREFIX = "sk16service-";
const FILES = ["./", "./index.html", "./app.js", "./kontroller.js", "./hem.js", "../preview.js", "../pdf.worker.js", "./icon-192.png", "./icon-512.png", "../fonts/nunito-latin-400-normal.woff2", "../fonts/nunito-latin-600-normal.woff2", "../fonts/nunito-latin-700-normal.woff2", "../fonts/nunito-latin-800-normal.woff2"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});
// Cache först (snabbt och fungerar utan nät), uppdatera i bakgrunden när nät finns.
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
