"use client";

import { useEffect, useState } from "react";
import { Alert, Field, Modal } from "@/components/ui";
import { fromLocalInput, toLocalInput } from "@/components/format";
import { api, errorMessage } from "@/lib/client/api";
import { PAY_TYPES, PAY_TYPE_LABEL, SECTORS, SECTOR_LABEL } from "@/lib/domain";
import type { WorkerDTO } from "@/lib/dto";

export function NewJornadaDialog({ onClose }: { onClose: () => void }) {
  const [workers, setWorkers] = useState<WorkerDTO[] | null>(null);
  const now = new Date();
  now.setSeconds(0, 0);
  const [f, setF] = useState({
    workerId: "",
    sector: "EVENTOS",
    site: "",
    description: "",
    payType: "JORNADA",
    rate: "",
    unitLabel: "",
    unitsTarget: "",
    scheduledStart: toLocalInput(now),
    scheduledEnd: toLocalInput(new Date(now.getTime() + 8 * 3_600_000)),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<WorkerDTO[]>("/api/workers")
      .then(setWorkers)
      .catch((e) => setError(errorMessage(e)));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/jornadas", {
        body: {
          ...f,
          unitLabel: f.payType === "DESTAJO" ? f.unitLabel : null,
          unitsTarget: f.payType === "DESTAJO" && f.unitsTarget ? Number(f.unitsTarget) : null,
          scheduledStart: fromLocalInput(f.scheduledStart),
          scheduledEnd: fromLocalInput(f.scheduledEnd),
          checkInAt: new Date().toISOString(),
        },
      });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  const rateLabel = f.payType === "JORNADA" ? "Pago por jornada (MXN)" : f.payType === "TURNO" ? "Tarifa por hora (MXN)" : "Tarifa por unidad (MXN)";

  return (
    <Modal open onClose={onClose} title="Nueva jornada (registra la entrada)" wide>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Trabajador">
            <select className="input" value={f.workerId} onChange={(e) => setF({ ...f, workerId: e.target.value })} required>
              <option value="">{workers ? "Selecciona…" : "Cargando…"}</option>
              {workers?.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.fullName} · {w.role} · {w.clabeMasked.slice(-6)}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Sector">
          <select className="input" value={f.sector} onChange={(e) => setF({ ...f, sector: e.target.value })}>
            {SECTORS.map((s) => (
              <option key={s} value={s}>
                {SECTOR_LABEL[s]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Tipo de pago">
          <select className="input" value={f.payType} onChange={(e) => setF({ ...f, payType: e.target.value })}>
            {PAY_TYPES.map((p) => (
              <option key={p} value={p}>
                {PAY_TYPE_LABEL[p]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Lugar / evento">
          <input className="input" value={f.site} onChange={(e) => setF({ ...f, site: e.target.value })} placeholder="Salón Las Flores" required maxLength={120} />
        </Field>
        <Field label="Descripción">
          <input className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Boda 300 pax" required maxLength={200} />
        </Field>
        <Field label={rateLabel} hint="Para probar en producción usa 0.01">
          <input className="input" value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value })} inputMode="decimal" placeholder="650.00" required />
        </Field>
        {f.payType === "DESTAJO" ? (
          <div className="grid grid-cols-2 gap-2">
            <Field label="Unidad">
              <input className="input" value={f.unitLabel} onChange={(e) => setF({ ...f, unitLabel: e.target.value })} placeholder="cajas" required maxLength={20} />
            </Field>
            <Field label="Meta">
              <input className="input" value={f.unitsTarget} onChange={(e) => setF({ ...f, unitsTarget: e.target.value })} inputMode="numeric" placeholder="400" />
            </Field>
          </div>
        ) : (
          <div />
        )}
        <Field label="Inicio programado">
          <input type="datetime-local" className="input" value={f.scheduledStart} onChange={(e) => setF({ ...f, scheduledStart: e.target.value })} required />
        </Field>
        <Field label="Fin programado">
          <input type="datetime-local" className="input" value={f.scheduledEnd} onChange={(e) => setF({ ...f, scheduledEnd: e.target.value })} required />
        </Field>
        {error && (
          <div className="sm:col-span-2">
            <Alert kind="error">{error}</Alert>
          </div>
        )}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn-primary" disabled={busy}>
            {busy ? "Guardando…" : "Registrar entrada"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
