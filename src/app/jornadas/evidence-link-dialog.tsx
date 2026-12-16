"use client";

import { useEffect, useState } from "react";
import { Alert, Modal } from "@/components/ui";
import { formatDateTimeMX } from "@/components/format";
import { api, errorMessage } from "@/lib/client/api";
import type { JornadaCardDTO } from "@/lib/dto";

interface LinkDTO {
  url: string;
  whatsappUrl: string;
  expiresAt: string;
  demoWorker: boolean;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false; // sin contexto seguro o sin gesto del usuario (Safari): se ofrece el botón manual
  }
}

export function EvidenceLinkDialog({ jornada, onClose }: { jornada: JornadaCardDTO; onClose: () => void }) {
  const [link, setLink] = useState<LinkDTO | null>(null);
  const [copied, setCopied] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api<LinkDTO>(`/api/jornadas/${jornada.id}/evidence-link`, { method: "POST" })
      .then(async (l) => {
        if (!alive) return;
        setLink(l);
        const ok = await copyText(l.url);
        if (alive) setCopied(ok);
      })
      .catch((e) => alive && setError(errorMessage(e)));
    return () => {
      alive = false;
    };
  }, [jornada.id]);

  return (
    <Modal open onClose={onClose} title="Enlace de evidencia para el trabajador">
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          <strong>{jornada.worker.fullName}</strong> podrá registrar su salida y subir su foto desde el celular, sin cuenta ni contraseña. El enlace
          solo sirve para la jornada <span className="mono">{jornada.folio}</span>.
        </p>
        {error && <Alert kind="error">{error}</Alert>}
        {!link && !error && <p className="text-sm text-slate-500">Generando enlace…</p>}
        {link && (
          <>
            {copied && <Alert kind="success">✓ Enlace copiado al portapapeles.</Alert>}
            <input
              readOnly
              value={link.url}
              onFocus={(e) => e.currentTarget.select()}
              className="input mono"
              aria-label="Enlace de evidencia"
            />
            <div className="flex flex-col gap-2 sm:flex-row">
              <button type="button" className="btn-secondary flex-1" onClick={async () => setCopied(await copyText(link.url))}>
                {copied ? "Copiar de nuevo" : "Copiar enlace"}
              </button>
              <a href={link.whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn-primary flex-1">
                Abrir WhatsApp
              </a>
            </div>
            {copied === false && <p className="text-xs text-slate-500">No se pudo copiar automáticamente: usa “Copiar enlace” o selecciona el texto.</p>}
            {link.demoWorker && <p className="text-xs text-slate-500">Trabajador demo: WhatsApp se abre sin destinatario para que elijas el contacto.</p>}
            <p className="text-xs text-slate-500">
              Vence el {formatDateTimeMX(link.expiresAt)} y deja de funcionar en cuanto se registra la salida. No lo compartas fuera de la cuadrilla.
            </p>
          </>
        )}
      </div>
    </Modal>
  );
}
