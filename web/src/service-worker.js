import { build, files, version } from "$service-worker";
const name = "sitewatch-" + version;
self.addEventListener("install", (e) =>
  e.waitUntil(
    caches.open(name).then((c) => c.addAll(["/", ...build, ...files])),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("sitewatch-") && k !== name)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== self.location.origin || e.request.method !== "GET") return;
  if (
    u.pathname === "/" ||
    build.includes(u.pathname) ||
    files.includes(u.pathname)
  )
    e.respondWith(
      caches
        .open(name)
        .then(async (c) => (await c.match(u.pathname)) || fetch(e.request)),
    );
});
