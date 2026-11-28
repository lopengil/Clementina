// Clementina service worker — makes the app installable and usable offline.
// App files are served cache-first (fast, works with no signal); the AI
// endpoint and Supabase are always network (never cached).

const CACHE = "clementina-v1";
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
  // Never cache the AI endpoint, Supabase, or other cross-origin APIs.
  if (url.pathname.startsWith("/api/") || url.hostname.includes("supabase")) return;
  // App navigations: serve the shell, falling back to cache offline.
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).catch(() => caches.match("index.html")));
    return;
  }
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok && url.origin === self.location.origin) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => hit))
  );
});
