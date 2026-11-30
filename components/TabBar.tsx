"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const tabs = [
  { href: "/", label: "Inicio", icon: "M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" },
  { href: "/historial", label: "Historial", icon: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" },
  { href: "/peso", label: "Peso", icon: "M5 21h14l-2-12H7zM9 9a3 3 0 0 1 6 0" },
  {
    href: "/ajustes",
    label: "Ajustes",
    icon: "M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4",
  },
];

export function TabBar() {
  return <TabBarView path={usePathname()} />;
}

/** Versión sin ruta activa, para el prerenderizado (la ruta llega en tiempo de ejecución). */
export function TabBarView({ path }: { path: string | null }) {
  return (
    <nav
      // Siempre pegada al borde inferior; el padding hace que su fondo cubra la zona del
      // indicador de inicio. Fondo opaco (sin backdrop-blur, que en iOS emborrona el texto).
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg"
      style={{ paddingBottom: "var(--safe-bottom)" }}
    >
      <ul className="mx-auto flex h-16 max-w-lg">
        {tabs.map((t) => {
          const active =
            path !== null && (t.href === "/" ? path === "/" || path.startsWith("/entreno") : path.startsWith(t.href));
          return (
            <li key={t.href} className="flex-1">
              <Link
                href={t.href}
                className={`flex h-full flex-col items-center justify-center gap-1 text-xs font-medium ${
                  active ? "text-accent" : "text-muted"
                }`}
              >
                <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                  <path d={t.icon} />
                </svg>
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
