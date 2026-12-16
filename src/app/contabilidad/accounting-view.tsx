"use client";

import { useMemo, useState } from "react";
import { usePolling } from "@/components/hooks/use-polling";
import { Alert, ReconBadge } from "@/components/ui";
import { formatDateTimeMX, formatMXN } from "@/components/format";
import { api, errorMessage } from "@/lib/client/api";
import type { toPaymentRowDTO } from "@/lib/accounting/query";

type Row = ReturnType<typeof toPaymentRowDTO>;

const FILTERS = [
  { id: "", label: "Todos" },
  { id: "CONCILIADO", label: "Conciliados" },
  { id: "PENDIENTE_VERIFICACION", label: "Por verificar" },
  { id: "EXCEPCIONES", label: "Excepciones" },
  { id: "SIMULADO", label: "Simulados" },
];

export function AccountingView({ initial }: { initial: Row[] }) {
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const qs = useMemo(() => {
    const p = new URLSearchParams();
    if (status) p.set("status", status);
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    return p.toString();
  }, [status, from, to]);
  const { data, refresh } = usePolling<Row[]>(`/api/accounting/payments${qs ? `?${qs}` : ""}`, { intervalMs: 3000, initial: qs ? undefined : initial });
  const rows = data ?? [];
  const [verifying, setVerifying] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const real = rows.filter((r) => r.source === "PEY");
  const total = real.filter((r) => ["CONCILIADO", "PENDIENTE_VERIFICACION", "ERROR_VERIFICACION"].includes(r.reconciliationStatus)).reduce((s, r) => s + r.amountCents, 0);
  const fees = real.reduce((s, r) => s + (r.feeCents ?? 0), 0);

  const exportHref = `/api/accounting/export${from || to ? `?${new URLSearchParams({ ...(from ? { from } : {}), ...(to ? { to } : {}) }).toString()}` : ""}`;

  async function verify(id: string) {
    setVerifying(id);
    setError(null);
    try {
      await api(`/api/accounting/payments/${id}/verify`, { method: "POST" });
      refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setVerifying(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Conciliación contable</h1>
          <p className="text-sm text-slate-500">Cada pago se verifica contra Pey (GET /transaction) usando su transactionId real de CoDi.</p>
        </div>
        <a href={exportHref} className="btn-primary px-5 py-3">
          ⬇ Exportar Póliza Contable (CSV)
        </a>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card p-4">
          <div className="label">Total pagado (real)</div>
          <div className="text-2xl font-extrabold">{formatMXN(total)}</div>
        </div>
        <div className="card p-4">
          <div className="label">Comisiones cobradas</div>
          <div className="text-2xl font-extrabold text-emerald-700">{formatMXN(fees)}</div>
        </div>
        <div className="card p-4">
          <div className="label">Pagos en la vista</div>
          <div className="text-2xl font-extrabold">{rows.length}</div>
        </div>
      </div>

      <div className="card flex flex-wrap items-end gap-3 p-4">
        <div className="flex flex-wrap gap-1">
          {FILTERS.map((f) => (
            <button key={f.id} onClick={() => setStatus(f.id)} className={`rounded-lg px-3 py-1.5 text-sm font-medium ${status === f.id ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700"}`}>
              {f.label}
            </button>
          ))}
        </div>
        <label className="ml-auto text-sm">
          <span className="label">Desde</span>
          <input type="date" className="input py-1.5" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="text-sm">
          <span className="label">Hasta</span>
          <input type="date" className="input py-1.5" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>

      {error && <Alert kind="error">{error}</Alert>}

      <section className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2">Folio</th>
                <th className="px-4 py-2">Trabajador</th>
                <th className="px-4 py-2">CLABE</th>
                <th className="px-4 py-2">Concepto</th>
                <th className="px-4 py-2 text-right">Monto</th>
                <th className="px-4 py-2">TransactionId CoDi</th>
                <th className="px-4 py-2">Fecha / hora</th>
                <th className="px-4 py-2">Destino</th>
                <th className="px-4 py-2">Estatus</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                    Sin pagos en esta vista.
                  </td>
                </tr>
              )}
              {rows.map((r) => (
                <tr key={r.id} className={r.source === "SIMULATOR" ? "bg-fuchsia-50/40" : ""}>
                  <td className="mono px-4 py-3">{r.folio}</td>
                  <td className="px-4 py-3">{r.worker}</td>
                  <td className="mono px-4 py-3">{r.clabeLast4 ? `••••${r.clabeLast4}` : "—"}</td>
                  <td className="px-4 py-3">{r.concept}</td>
                  <td className="px-4 py-3 text-right font-semibold">
                    {formatMXN(r.amountCents)}
                    {r.expectedAmountCents !== null && r.expectedAmountCents !== r.amountCents && (
                      <div className="text-xs font-normal text-rose-600">esperado {formatMXN(r.expectedAmountCents)}</div>
                    )}
                  </td>
                  <td className="mono max-w-[200px] break-all px-4 py-3">{r.transactionId}</td>
                  <td className="whitespace-nowrap px-4 py-3">{formatDateTimeMX(r.datePaid)}</td>
                  <td className="px-4 py-3 text-xs">{r.destination === "WORKER_ACCOUNT" ? "CLABE trabajador" : r.destination === "CONCENTRADORA" ? "Concentradora (puente)" : "—"}</td>
                  <td className="px-4 py-3">
                    <ReconBadge status={r.reconciliationStatus} />
                    {r.source === "PEY" && ["PENDIENTE_VERIFICACION", "ERROR_VERIFICACION"].includes(r.reconciliationStatus) && (
                      <button className="mt-1 block text-xs font-semibold text-emerald-700 hover:underline disabled:opacity-50" disabled={verifying === r.id} onClick={() => verify(r.id)}>
                        {verifying === r.id ? "Verificando…" : "Verificar con Pey"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <p className="text-xs text-slate-500">
        La póliza incluye solo pagos reales de Pey en partida doble (cargo a gasto o cuenta puente, abono a bancos). Los pagos simulados se excluyen; las
        excepciones se listan al final para revisión.
      </p>
    </div>
  );
}
