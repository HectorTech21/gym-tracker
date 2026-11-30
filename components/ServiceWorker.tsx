"use client";

import { useEffect } from "react";

/** Páginas que se guardan para poder abrir la app sin cobertura. */
const WARM_PATHS = ["/", "/entreno", "/historial", "/peso", "/ajustes"];
const WARM_KEY = "gt.sw.warmedAt";
const WARM_EVERY_MS = 6 * 3600 * 1000;

/** Registra el service worker (solo en producción) y precarga las páginas principales. */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js")
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => {
        if (location.pathname.startsWith("/login") || !navigator.onLine) return;
        let last = 0;
        try {
          last = Number(localStorage.getItem(WARM_KEY) ?? 0);
        } catch {
          /* ignorar */
        }
        if (Date.now() - last < WARM_EVERY_MS) return;
        reg.active?.postMessage({ type: "warm", paths: WARM_PATHS });
        try {
          localStorage.setItem(WARM_KEY, String(Date.now()));
        } catch {
          /* ignorar */
        }
      })
      .catch(() => {});
  }, []);
  return null;
}
