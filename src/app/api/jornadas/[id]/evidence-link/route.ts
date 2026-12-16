import { route, noStore, notFound, conflict, publicBaseUrl } from "@/lib/http";
import { prisma } from "@/lib/db";
import { decrypt } from "@/lib/crypto";
import { audit } from "@/lib/audit";
import { EVIDENCE_LINK_TTL_SEC, signLinkToken } from "@/lib/signed-token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// Emite el enlace público firmado para que el trabajador suba su evidencia (requiere sesión).
export const POST = route<Ctx>({ mutation: true, limit: "linkIssue" }, async (req, { params }) => {
  const { id } = await params;
  const j = await prisma.jornada.findUnique({ where: { id }, include: { worker: true } });
  if (!j) throw notFound();
  if (j.status !== "EN_CURSO") throw conflict("El enlace de evidencia solo se envía a jornadas en curso.");

  const { token, expiresAt } = signLinkToken("evidence", j.id, EVIDENCE_LINK_TTL_SEC);
  const url = `${publicBaseUrl(req)}/evidencia/${j.id}?t=${token}`;
  const firstName = j.worker.fullName.split(" ")[0] ?? "";
  const text = `Hola ${firstName}, al terminar tu jornada ${j.folio} (${j.site}) registra tu salida y sube tu foto de evidencia aquí: ${url}`;
  // Trabajadores demo tienen teléfono ficticio: WhatsApp se abre sin destinatario.
  const whatsappUrl = j.worker.isDemo
    ? `https://wa.me/?text=${encodeURIComponent(text)}`
    : `https://wa.me/52${decrypt(j.worker.phoneEnc)}?text=${encodeURIComponent(text)}`;

  await audit(prisma, "EVIDENCE_LINK_ISSUED", "Jornada", j.id, "supervisor", { expiresAt: expiresAt.toISOString() });
  return noStore({ url, whatsappUrl, expiresAt: expiresAt.toISOString(), demoWorker: j.worker.isDemo });
});
