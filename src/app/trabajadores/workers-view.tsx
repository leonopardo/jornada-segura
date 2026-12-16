"use client";

import { useState } from "react";
import { api, errorMessage } from "@/lib/client/api";
import { workerCreateSchema } from "@/lib/validation/schemas";
import { bankFromClabe, isValidClabe } from "@/lib/clabe";
import { Alert, BankStatusBadge, Field } from "@/components/ui";
import type { WorkerDTO } from "@/lib/dto";

const EMPTY = { fullName: "", role: "", phone: "", clabe: "" };

export function WorkersView({ initial }: { initial: WorkerDTO[] }) {
  const [workers, setWorkers] = useState(initial);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "success" | "error" | "warn"; text: string } | null>(null);
  const [refreshing, setRefreshing] = useState<string | null>(null);

  const clabeDigits = form.clabe.replace(/\D/g, "");
  const clabeHint =
    clabeDigits.length === 18
      ? isValidClabe(clabeDigits)
        ? `✓ ${bankFromClabe(clabeDigits).name}`
        : "✗ Dígito verificador inválido"
      : `${clabeDigits.length}/18 dígitos`;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const parsed = workerCreateSchema.safeParse(form);
    if (!parsed.success) {
      setMsg({ kind: "error", text: parsed.error.issues[0]?.message ?? "Revisa los datos." });
      return;
    }
    setBusy(true);
    try {
      const w = await api<WorkerDTO>("/api/workers", { body: parsed.data });
      setWorkers((list) => [w, ...list]);
      setForm(EMPTY);
      const text =
        w.bankAccountStatus === "ACTIVE"
          ? "Trabajador registrado. Su CLABE ya está activa en CoDi."
          : w.bankAccountStatus === "PENDING_BANXICO"
            ? "Trabajador registrado. Su CLABE quedó en validación con Banxico (hasta 5 días hábiles); mientras tanto los cobros van a la cuenta concentradora."
            : `Trabajador registrado, pero la CLABE no se pudo registrar en Pey${w.bankAccountError ? `: ${w.bankAccountError}` : ""}. Puedes reintentar con “Actualizar estado”.`;
      setMsg({ kind: w.bankAccountStatus === "NOT_REGISTERED" || w.bankAccountStatus === "ERROR" ? "warn" : "success", text });
    } catch (err) {
      setMsg({ kind: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function refresh(id: string) {
    setRefreshing(id);
    try {
      const w = await api<WorkerDTO>(`/api/workers/${id}/refresh-bank-account`, { method: "POST" });
      setWorkers((list) => list.map((x) => (x.id === id ? w : x)));
    } catch (err) {
      setMsg({ kind: "error", text: errorMessage(err) });
    } finally {
      setRefreshing(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">Gestión de cuadrilla</h1>
        <p className="text-sm text-slate-500">Alta rápida: la CLABE se registra en Pey para recibir pagos CoDi directo en la cuenta del trabajador.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <form onSubmit={submit} className="card h-fit space-y-3 p-5">
          <h2 className="font-bold">Alta de trabajador</h2>
          <Field label="Nombre completo">
            <input className="input" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Como aparece en su cuenta bancaria" maxLength={120} required autoComplete="off" />
          </Field>
          <Field label="Puesto / rol">
            <input className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} placeholder="Mesero, albañil, cargador…" maxLength={60} required />
          </Field>
          <Field label="Teléfono (10 dígitos)" hint="Para enviarle su recibo por WhatsApp.">
            <input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} inputMode="numeric" placeholder="5512345678" maxLength={14} required autoComplete="off" />
          </Field>
          <Field label="CLABE interbancaria (18 dígitos)" hint={clabeHint}>
            <input className="input mono" value={form.clabe} onChange={(e) => setForm({ ...form, clabe: e.target.value })} inputMode="numeric" placeholder="000000000000000000" maxLength={22} required autoComplete="off" />
          </Field>
          {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
          <button className="btn-primary w-full" disabled={busy}>
            {busy ? "Registrando en Pey…" : "Registrar trabajador"}
          </button>
          <p className="text-xs text-slate-500">🔒 La CLABE y el teléfono se guardan cifrados (AES-256-GCM). Solo se muestran los últimos 4 dígitos.</p>
        </form>

        <section className="card overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-3">
            <h2 className="font-bold">Cuadrilla ({workers.length})</h2>
          </div>
          {workers.length === 0 ? (
            <p className="px-5 py-8 text-sm text-slate-500">Sin trabajadores todavía. Registra uno o carga un escenario demo desde el Dashboard.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-2">Trabajador</th>
                    <th className="px-4 py-2">CLABE</th>
                    <th className="px-4 py-2">Teléfono</th>
                    <th className="px-4 py-2">Cuenta CoDi</th>
                    <th className="px-4 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {workers.map((w) => (
                    <tr key={w.id}>
                      <td className="px-4 py-3">
                        <div className="font-medium">
                          {w.fullName} {w.isDemo && <span className="badge ml-1 bg-slate-100 text-slate-500">demo</span>}
                        </div>
                        <div className="text-xs text-slate-500">{w.role}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="mono">{w.clabeMasked}</div>
                        <div className="text-xs text-slate-500">{w.bankName}</div>
                      </td>
                      <td className="mono px-4 py-3">{w.phoneMasked}</td>
                      <td className="px-4 py-3">
                        <BankStatusBadge status={w.bankAccountStatus} />
                        {w.bankAccountError && <div className="mt-1 max-w-[220px] text-xs text-rose-600">{w.bankAccountError}</div>}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {!w.isDemo && w.bankAccountStatus !== "ACTIVE" && (
                          <button className="btn-secondary btn-sm" disabled={refreshing === w.id} onClick={() => refresh(w.id)}>
                            {refreshing === w.id ? "Consultando…" : "Actualizar estado"}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
