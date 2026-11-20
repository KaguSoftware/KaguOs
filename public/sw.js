/*
 * KaguOs service worker — deliberately minimal.
 *
 * It does ONE thing: when a page navigation fails because the device is
 * offline, it shows /offline.html instead of the browser's dinosaur. It does
 * not cache pages, data or API responses. Everything in this app sits behind a
 * login and much of it is sensitive (ledger, contracts, project secrets,
 * messages), so a cache that outlives a sign-out — or serves one user's page to
 * the next person on a shared device — is a worse problem than being offline.
 *
 * Bump CACHE when offline.html changes so installed clients pick it up.
 */
const CACHE = "kagu-offline-v1";
const OFFLINE_URL = "/offline.html";
// Everything offline.html needs to render with no network.
const PRECACHE = [OFFLINE_URL, "/icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  // The offline page's own assets: network first, cache when there is none.
  const url = new URL(event.request.url);
  if (url.origin === self.location.origin && PRECACHE.includes(url.pathname) && event.request.mode !== "navigate") {
    event.respondWith(fetch(event.request).catch(() => caches.match(url.pathname)));
    return;
  }

  // Otherwise only top-level page loads. Next's client-side navigations, RSC
  // fetches, server actions and Supabase calls all pass straight through.
  if (event.request.mode !== "navigate") return;

  event.respondWith(
    fetch(event.request).catch(async () => {
      const cached = await caches.match(OFFLINE_URL);
      return cached ?? Response.error();
    }),
  );
});
