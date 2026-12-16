"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { usePolling } from "@/components/hooks/use-polling";
import { api, errorMessage } from "@/lib/client/api";
import { formatMXN } from "@/components/format";

interface Pending {
  id: string;
  method: string;
  folio: string;
  worker: string;
  amountCents: number;
  expiresAt: string;
}

// Barra discreta para simular el webhook localmente (RF-12). El servidor exige
// ENABLE_DEMO_SIMULATOR=true; esta barra solo es la interfaz.
export function SimulatorBar() {
  const pathname = usePathname();
  const hidden = pathname.startsWith("/recibo") || pathname.startsWith("/evidencia");
  const { data, refresh, error } = usePolling<Pending[]>(hidden ? null : "/api/simulator/pending", { intervalMs: 2000 });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  if (hidden) return null;

  async function pay(id: string, wrongAmount: boolean) {
    setBusy(id);
    setMsg(null);
    try {
      const p = data?.find((x) => x.id === id);
      const r = await api<{ outcome: string; status?: string }>("/api/simulator/pay", {
        body: { paymentRequestId: id, amountOverride: wrongAmount && p ? ((p.amountCents + 100) / 100).toFixed(2) : undefined },
      });
      setMsg(`Webhook simulado → ${r.outcome}${r.status ? ` (${r.status})` : ""}`);
      refresh();
    } catch (e) {
      setMsg(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const count = data?.length ?? 0;
  return (
    <div className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-fuchsia-300 bg-fuchsia-950/95 text-fuchsia-50 backdrop-blur">
      <div className="mx-auto max-w-7xl px-4 py-2 sm:px-6">
        <div className="flex items-center gap-3 text-xs">
          <span className="font-bold uppercase tracking-wider">🧪 Simulador de webhook</span>
          <span className="opacity-80">Solo pruebas locales · los pagos simulados no cuentan en KPIs ni en la póliza</span>
          <button className="ml-auto rounded-md bg-fuchsia-800 px-2 py-1 font-semibold hover:bg-fuchsia-700" onClick={() => setOpen((v) => !v)}>
            {open ? "Ocultar" : `Cobros pendientes (${count})`}
          </button>
        </div>
        {open && (
          <div className="mt-2 max-h-48 space-y-1 overflow-y-auto pb-1">
            {error && <p className="text-xs text-fuchsia-200">El simulador no está habilitado en el servidor (ENABLE_DEMO_SIMULATOR).</p>}
            {count === 0 && !error && <p className="text-xs opacity-80">No hay cobros CoDi vigentes. Genera uno con “Liquidar Jornada con CoDi”.</p>}
            {data?.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-fuchsia-900/60 px-3 py-1.5 text-xs">
                <span className="font-mono">{p.folio}</span>
                <span>{p.worker}</span>
                <span className="font-semibold">{formatMXN(p.amountCents)}</span>
                <span className="rounded bg-fuchsia-800 px-1.5">{p.method}</span>
                <span className="ml-auto flex gap-2">
                  <button disabled={busy === p.id} onClick={() => pay(p.id, false)} className="rounded-md bg-emerald-500 px-2 py-1 font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-50">
                    Simular pago recibido
                  </button>
                  <button disabled={busy === p.id} onClick={() => pay(p.id, true)} className="rounded-md bg-fuchsia-700 px-2 py-1 hover:bg-fuchsia-600 disabled:opacity-50" title="Prueba la detección de monto discrepante">
                    Monto incorrecto
                  </button>
                </span>
              </div>
            ))}
            {msg && <p className="text-xs text-fuchsia-200">{msg}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
