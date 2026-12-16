import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import "./globals.css";
import { Nav } from "@/components/nav";
import { SimulatorBar } from "@/components/simulator-bar";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

// Todas las páginas se renderizan por petición: necesario para la CSP con nonce
// y porque muestran datos en vivo.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Jornada Segura · Liquidación instantánea con CoDi",
  description: "Paga jornadas, turnos y destajos verificados directo a la CLABE del trabajador, sin comisiones ni efectivo.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#059669" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await headers(); // fuerza render dinámico (nonce de CSP)
  const authed = await verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value);
  const simulatorUi = process.env.NEXT_PUBLIC_ENABLE_DEMO_SIMULATOR === "true";
  return (
    <html lang="es-MX">
      <body className="min-h-screen">
        {authed && <Nav simulator={simulatorUi} />}
        <main className={`mx-auto max-w-7xl px-4 py-6 sm:px-6 ${authed && simulatorUi ? "pb-28" : ""}`}>{children}</main>
        {authed && simulatorUi && <SimulatorBar />}
      </body>
    </html>
  );
}
