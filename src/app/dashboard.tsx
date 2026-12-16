"use client";

import Link from "next/link";
import { useState } from "react";
import { usePolling } from "@/components/hooks/use-polling";
import { Alert, Modal, ReconBadge } from "@/components/ui";
import { formatDateTimeMX, formatMXN } from "@/components/format";
import { api, errorMessage } from "@/lib/client/api";
import type { Kpis } from "@/lib/kpis";

const TEMPLATES = [
  { id: "EVENTOS", icon: "🍽️", title: "Banquetes / Eventos", text: "Meseros, capitán, garrotero, lavaloza y guardia de acceso." },
  { id: "OBRA", icon: "🏗️", title: "Obra / Mantenimiento", text: "Albañil, ayudantes, electricista a destajo (m²) y velador." },
  { id: "LOGISTICA", icon: "📦", title: "Logística", text: "Cargadores a destajo (cajas), chofer por turno y guardia nocturno." },
] as const;

export function Dashboard({ initial }: { initial: Kpis }) {
  const { data } = usePolling<Kpis>("/api/dashboard/kpis", { initial });
  const k = data ?? initial;
  const [demoOpen, setDemoOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  async function load(template: string) {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ created: number; label: string }>("/api/demo/load", { body: { template } });
      setMsg({ kind: "success", text: `Escenario “${r.label}” cargado: ${r.created} trabajadores con sus jornadas, incluida una de prueba de $0.01 MXN lista para liquidar.` });
      setDemoOpen(false);
    } catch (e) {
      setMsg({ kind: "error", text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }

  async function clear() {
    if (!confirm("¿Borrar los datos demo? Las jornadas con pagos reales de Pey se conservan.")) return;
    setBusy(true);
    try {
      const r = await api<{ jornadas: number; workers: number }>("/api/demo/clear", { method: "POST" });
      setMsg({ kind: "success", text: `Demo limpiada: ${r.jornadas} jornadas y ${r.workers} trabajadores.` });
    } catch (e) {
      setMsg({ kind: "error", text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Dashboard del supervisor</h1>
          <p className="text-sm text-slate-500">Liquidación instantánea por jornada, turno o destajo verificado · actualización en vivo</p>
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={clear} disabled={busy}>
            Limpiar demo
          </button>
          <button className="btn-primary px-5 py-3 text-base shadow-lg shadow-emerald-600/20" onClick={() => setDemoOpen(true)} disabled={busy}>
            ⚡ Cargar Escenario Demo
          </button>
        </div>
      </div>

      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi
          title="Total dispersado hoy"
          value={formatMXN(k.totalPaidTodayCents)}
          foot={
            <span className="font-semibold text-emerald-700">
              {formatMXN(k.feesPaidCents)} en comisiones
            </span>
          }
          accent
        />
        <Kpi title="Jornadas liquidadas hoy" value={String(k.jornadasPagadasHoy)} foot={`${k.listosParaPagar} listas para pagar`} />
        <Kpi title="Pendientes de validación" value={String(k.pendientesValidacion)} foot={`${k.enCurso} jornadas en curso`} />
        <Kpi
          title="Eficiencia contable"
          value={k.eficienciaContable === null ? "—" : `${k.eficienciaContable}%`}
          foot={`${k.pagosConciliados} de ${k.pagosReales} pagos conciliados con Pey`}
        />
      </div>
      {k.simulatedTodayCents > 0 && (
        <p className="text-xs text-fuchsia-700">Hoy hay {formatMXN(k.simulatedTodayCents)} en pagos simulados (no incluidos en los KPIs).</p>
      )}

      <section className="card">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
          <h2 className="font-bold">Últimas liquidaciones</h2>
          <Link href="/contabilidad" className="text-sm font-semibold text-emerald-700 hover:underline">
            Ver conciliación →
          </Link>
        </div>
        {k.recent.length === 0 ? (
          <p className="px-5 py-6 text-sm text-slate-500">Aún no hay pagos. Carga un escenario demo y liquida la jornada de prueba de $0.01 MXN.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {k.recent.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <span className="mono text-slate-500">{p.folio}</span>
                <span className="font-medium">{p.worker}</span>
                <span className="font-semibold">{formatMXN(p.amountCents)}</span>
                <ReconBadge status={p.reconciliationStatus} />
                <span className="mono ml-auto hidden text-slate-400 md:inline">{p.transactionId}</span>
                <span className="text-xs text-slate-500">{formatDateTimeMX(p.datePaid)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Modal open={demoOpen} onClose={() => setDemoOpen(false)} title="Cargar escenario demo">
        <p className="mb-4 text-sm text-slate-600">
          Crea una cuadrilla realista con jornadas en cada etapa. Cada plantilla incluye un <strong>turno de prueba de $0.01 MXN</strong> listo
          para liquidar con Pey en producción.
        </p>
        <div className="space-y-2">
          {TEMPLATES.map((t) => (
            <button
              key={t.id}
              disabled={busy}
              onClick={() => load(t.id)}
              className="flex w-full items-start gap-3 rounded-xl border border-slate-200 p-4 text-left hover:border-emerald-400 hover:bg-emerald-50 disabled:opacity-50"
            >
              <span className="text-2xl">{t.icon}</span>
              <span>
                <span className="block font-bold">{t.title}</span>
                <span className="block text-sm text-slate-600">{t.text}</span>
              </span>
            </button>
          ))}
        </div>
        <p className="mt-4 text-xs text-slate-500">
          Los trabajadores demo usan CLABEs ficticias y no se registran en Pey: sus cobros llegan a la cuenta concentradora de tu API Key.
        </p>
      </Modal>
    </div>
  );
}

function Kpi({ title, value, foot, accent }: { title: string; value: string; foot: React.ReactNode; accent?: boolean }) {
  return (
    <div className={`card p-5 ${accent ? "border-emerald-200 bg-gradient-to-br from-emerald-50 to-white" : ""}`}>
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</div>
      <div className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">{value}</div>
      <div className="mt-1 text-xs text-slate-500">{foot}</div>
    </div>
  );
}
