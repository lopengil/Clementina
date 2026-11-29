// Clementina service worker — makes the app installable and usable offline.
// Strategy: network-first for our own files (so new deploys and config changes
// show up immediately when online), falling back to the cache when offline.
// The AI endpoint and Supabase are never intercepted.

const CACHE = "clementina-v4";
const CORE = [
  "./", "index.html", "styles.css", "manifest.webmanifest",
  "config.js", "js/app.js", "js/ui.js", "js/i18n.js",
  "js/store.js", "js/supabase.js", "js/ai.js", "icons/icon.svg",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Only handle our own origin; let the AI endpoint, Supabase and CDNs go straight to the network.
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  e.respondWith(
    fetch(req)
      .then((res) => { if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; })
      .catch(() => caches.match(req).then((hit) => hit || (req.mode === "navigate" ? caches.match("index.html") : undefined)))
  );
});
