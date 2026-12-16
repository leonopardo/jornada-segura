"use client";

import { useEffect, type ReactNode } from "react";
import type { BankAccountStatus, ComplianceLevel, JornadaStatus, ReconciliationStatus } from "@/lib/domain";
import { BANK_STATUS_LABEL, RECON_LABEL, STATUS_LABEL } from "@/lib/domain";

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className={`card max-h-[95vh] w-full overflow-y-auto rounded-b-none sm:rounded-2xl ${wide ? "sm:max-w-2xl" : "sm:max-w-lg"}`}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-5 py-4">
          <h2 className="text-base font-bold text-slate-900">{title}</h2>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Cerrar">
            ✕
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

const STATUS_STYLE: Record<JornadaStatus, string> = {
  EN_CURSO: "bg-sky-100 text-sky-800",
  EVIDENCIA_SUBIDA: "bg-amber-100 text-amber-800",
  LISTO_PARA_PAGAR: "bg-violet-100 text-violet-800",
  PAGADO: "bg-emerald-100 text-emerald-800",
  CANCELADA: "bg-slate-200 text-slate-600",
};

export function StatusBadge({ status }: { status: string }) {
  const s = status as JornadaStatus;
  return <span className={`badge ${STATUS_STYLE[s] ?? "bg-slate-100"}`}>{STATUS_LABEL[s] ?? status}</span>;
}

const BANK_STYLE: Record<BankAccountStatus, string> = {
  ACTIVE: "bg-emerald-100 text-emerald-800",
  PENDING_BANXICO: "bg-amber-100 text-amber-800",
  ERROR: "bg-rose-100 text-rose-800",
  NOT_REGISTERED: "bg-slate-200 text-slate-700",
};

export function BankStatusBadge({ status }: { status: string }) {
  const s = status as BankAccountStatus;
  const icon = s === "ACTIVE" ? "✓" : s === "PENDING_BANXICO" ? "⏳" : s === "ERROR" ? "!" : "○";
  return (
    <span className={`badge ${BANK_STYLE[s] ?? "bg-slate-100"}`}>
      {icon} {BANK_STATUS_LABEL[s] ?? status}
    </span>
  );
}

const LEVEL_STYLE: Record<ComplianceLevel, { cls: string; label: string; dot: string }> = {
  CUMPLE: { cls: "bg-emerald-50 text-emerald-800 border-emerald-200", label: "Cumple", dot: "bg-emerald-500" },
  REVISAR: { cls: "bg-amber-50 text-amber-800 border-amber-200", label: "Revisar", dot: "bg-amber-500" },
  NO_CUMPLE: { cls: "bg-rose-50 text-rose-800 border-rose-200", label: "No cumple", dot: "bg-rose-500" },
};

export function ComplianceBadge({ level, score }: { level: string | null; score: number | null }) {
  if (!level) return null;
  const s = LEVEL_STYLE[level as ComplianceLevel];
  if (!s) return null;
  return (
    <span className={`badge border ${s.cls}`}>
      <span className={`h-2 w-2 rounded-full ${s.dot}`} /> {s.label} · {score ?? 0}
    </span>
  );
}

const RECON_STYLE: Partial<Record<ReconciliationStatus, string>> = {
  CONCILIADO: "bg-emerald-100 text-emerald-800",
  PENDIENTE_VERIFICACION: "bg-sky-100 text-sky-800",
  PAGO_EXCEDENTE: "bg-rose-100 text-rose-800",
  MONTO_DISCREPANTE: "bg-rose-100 text-rose-800",
  SIN_COBRO: "bg-rose-100 text-rose-800",
  ERROR_VERIFICACION: "bg-amber-100 text-amber-800",
  SIMULADO: "bg-fuchsia-100 text-fuchsia-800",
};

export function ReconBadge({ status }: { status: string }) {
  const s = status as ReconciliationStatus;
  return <span className={`badge ${RECON_STYLE[s] ?? "bg-slate-100"}`}>{RECON_LABEL[s] ?? status}</span>;
}

export function Alert({ kind = "info", children }: { kind?: "info" | "warn" | "error" | "success"; children: ReactNode }) {
  const cls = {
    info: "border-sky-200 bg-sky-50 text-sky-900",
    warn: "border-amber-200 bg-amber-50 text-amber-900",
    error: "border-rose-200 bg-rose-50 text-rose-900",
    success: "border-emerald-200 bg-emerald-50 text-emerald-900",
  }[kind];
  return <div className={`rounded-xl border px-3 py-2.5 text-sm ${cls}`}>{children}</div>;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}
