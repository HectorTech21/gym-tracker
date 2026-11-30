/* Service worker de Gym.
 * - Estáticos de Next (/_next/static) e iconos: caché primero (llevan hash).
 * - Páginas: red primero (máx. 4 s) y, si no hay cobertura, la última copia guardada.
 * - Supabase y el resto: directo a la red (la app gestiona lo offline con su cola).
 */
const VERSION = "v2";
const STATIC_CACHE = `gym-static-${VERSION}`;
const PAGES_CACHE = `gym-pages-${VERSION}`;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => ![STATIC_CACHE, PAGES_CACHE].includes(k)).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms));
}

async function cacheFirst(request) {
  const cached = await caches.match(request, { ignoreSearch: true });
  if (cached) return cached;
  const res = await fetch(request);
  if (res.ok) {
    const cache = await caches.open(STATIC_CACHE);
    cache.put(request, res.clone());
  }
  return res;
}

async function networkFirstPage(request) {
  const cache = await caches.open(PAGES_CACHE);
  const url = new URL(request.url);
  const key = url.origin + url.pathname; // ignorar query
  try {
    const res = await Promise.race([fetch(request), timeout(4000)]);
    // No guardar redirecciones (p. ej. a /login): Safari no las acepta como navegación.
    if (res.ok && !res.redirected) cache.put(key, res.clone());
    return res;
  } catch (err) {
    const cached = await cache.match(key);
    if (cached) return cached;
    throw err;
  }
}

/**
 * Precarga (la pide la app tras iniciar sesión): guarda las páginas principales y
 * los ficheros /_next/static que usan, para poder abrir la app sin cobertura.
 */
async function warm(paths) {
  const pages = await caches.open(PAGES_CACHE);
  const statics = await caches.open(STATIC_CACHE);
  for (const path of paths) {
    try {
      const url = new URL(path, self.location.origin);
      const res = await fetch(url, { credentials: "same-origin", cache: "no-store" });
      if (!res.ok || res.redirected) continue; // sin sesión → redirige a /login: no se guarda
      const html = await res.clone().text();
      await pages.put(url.origin + url.pathname, res);
      const assets = [...new Set([...html.matchAll(/\/_next\/static\/[^"'\s)\\]+/g)].map((m) => m[0]))];
      await Promise.all(
        assets.map(async (a) => {
          if (await statics.match(a, { ignoreSearch: true })) return;
          try {
            const r = await fetch(a);
            if (r.ok) await statics.put(a, r);
          } catch {
            /* sin red */
          }
        }),
      );
    } catch {
      /* sin red: se intentará en la próxima apertura */
    }
  }
}

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "warm" && Array.isArray(event.data.paths)) {
    event.waitUntil(warm(event.data.paths));
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(cacheFirst(request));
    return;
  }
  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(request));
  }
});
