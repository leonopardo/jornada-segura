"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { api } from "@/lib/client/api";

const LINKS = [
  { href: "/", label: "Dashboard" },
  { href: "/trabajadores", label: "Cuadrilla" },
  { href: "/jornadas", label: "Jornadas" },
  { href: "/contabilidad", label: "Contabilidad" },
];

export function Nav({ simulator }: { simulator: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  if (pathname.startsWith("/recibo") || pathname.startsWith("/evidencia") || pathname === "/login") return null;

  async function logout() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    router.replace("/login");
    router.refresh();
  }

  return (
    <header className="no-print sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-extrabold tracking-tight text-slate-900">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-600 text-sm text-white">JS</span>
          <span className="hidden sm:inline">Jornada Segura</span>
        </Link>
        <nav className="flex flex-1 gap-1 overflow-x-auto">
          {LINKS.map((l) => {
            const active = l.href === "/" ? pathname === "/" : pathname.startsWith(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium ${active ? "bg-emerald-50 text-emerald-700" : "text-slate-600 hover:bg-slate-100"}`}
              >
                {l.label}
              </Link>
            );
          })}
        </nav>
        {simulator ? (
          <span className="badge hidden bg-rose-100 text-rose-700 md:inline-flex">● Simulador activo</span>
        ) : (
          <span className="badge hidden bg-emerald-100 text-emerald-800 md:inline-flex">● Producción Pey</span>
        )}
        <button onClick={logout} className="btn-secondary btn-sm">
          Salir
        </button>
      </div>
    </header>
  );
}
