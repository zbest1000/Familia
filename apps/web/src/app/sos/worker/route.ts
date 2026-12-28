export const dynamic = "force-dynamic";

/**
 * The service worker that keeps the page /sos, so that it opens without a network. It has no
 * say over any other page. It keeps the page and the files that the page loads, and nothing
 * about anyone: the card itself is in lib/emergency/device.ts.
 *
 * The page is kept with its headers. Its policy has the nonce that its scripts have, so both
 * still fit together later.
 */
const WORKER = String.raw`
const CACHE = "emergency-card-1";
const PAGE = "/sos";
const WAIT_MS = 4000;
const ANY = { ignoreVary: true };

/** The page's own scripts, styles and fonts. Next.js writes some without the first part. */
const filesIn = (html) =>
  new Set(
    [...html.matchAll(/static\/(?:chunks|css|media)\/[^"'\\<>\s]+/g)].map(
      ([path]) => new URL("/_next/" + path, self.location.origin).href,
    ),
  );

async function kept(cache, url) {
  const before = await cache.match(url, ANY);
  if (before) return before;
  const response = await fetch(url);
  if (!response.ok) throw new Error("not kept");
  await cache.put(url, response.clone());
  return response;
}

/** All or nothing: the page is replaced only once everything that it needs is there. */
async function keep(response) {
  const cache = await caches.open(CACHE);
  const files = filesIn(await response.clone().text());
  for (const url of [...files]) {
    const file = await kept(cache, url);
    if (!url.endsWith(".css")) continue;
    for (const [, path] of (await file.clone().text()).matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
      const inside = new URL(path, url);
      if (inside.origin !== self.location.origin) continue;
      files.add(inside.href);
      await kept(cache, inside.href);
    }
  }
  await cache.put(PAGE, response);
  for (const { url } of await cache.keys()) {
    if (!files.has(url) && new URL(url).pathname !== PAGE) await cache.delete(url);
  }
}

async function fromNetwork() {
  const response = await fetch(PAGE, { credentials: "omit", cache: "no-store" });
  if (!response.ok) throw new Error("no page");
  return response;
}

async function page(event) {
  const cached = await caches.match(PAGE, ANY);
  const network = fromNetwork();
  event.waitUntil(network.then((response) => keep(response.clone())).catch(() => undefined));
  const copyOf = network.then((response) => response.clone());
  if (!cached) return copyOf;
  const late = new Promise((done) => setTimeout(() => done(cached), WAIT_MS));
  return Promise.race([copyOf.catch(() => cached), late]);
}

self.addEventListener("install", (event) => {
  event.waitUntil(fromNetwork().then(keep).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  const { method, mode, url } = event.request;
  const { origin, pathname } = new URL(url);
  if (method !== "GET" || origin !== self.location.origin) return;
  if (mode === "navigate" && pathname === PAGE) return event.respondWith(page(event));
  if (!pathname.startsWith("/_next/static/")) return;
  event.respondWith(caches.match(url, ANY).then((found) => found ?? fetch(event.request)));
});
`;

export const GET = () =>
  new Response(WORKER, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "no-cache",
      // It is one folder below the page that it keeps.
      "Service-Worker-Allowed": "/sos",
    },
  });
