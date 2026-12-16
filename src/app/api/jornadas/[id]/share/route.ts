import { route, noStore, notFound, conflict } from "@/lib/http";
import { prisma } from "@/lib/db";
import { decrypt } from "@/lib/crypto";
import { formatMXN } from "@/lib/money";
import { audit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// Genera el enlace wa.me para enviar el recibo al trabajador. El teléfono se descifra
// solo aquí, bajo sesión y a petición explícita del supervisor.
export const POST = route<Ctx>({ mutation: true }, async (req, { params }) => {
  const { id } = await params;
  const j = await prisma.jornada.findUnique({ where: { id }, include: { worker: true } });
  if (!j) throw notFound();
  if (j.status !== "PAGADO") throw conflict("El recibo estará disponible cuando la jornada esté pagada.");
  if (j.worker.isDemo) throw conflict("Trabajador demo: su teléfono es ficticio, no se envía WhatsApp.");

  const proto = process.env.NODE_ENV === "production" ? "https" : req.nextUrl.protocol.replace(":", "");
  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").split(",")[0]!.trim();
  if (!/^[A-Za-z0-9.\-]+(:\d{1,5})?$/.test(host)) throw conflict("No se pudo construir el enlace del recibo.");
  const receiptUrl = `${proto}://${host}/recibo/${j.id}?t=${j.receiptToken}`;
  const text = `Hola ${j.worker.fullName.split(" ")[0]}, tu pago de ${formatMXN(j.approvedAmountCents ?? 0)} por la jornada ${j.folio} ya está liquidado vía CoDi (0% comisión). Recibo: ${receiptUrl}`;
  const phone = decrypt(j.worker.phoneEnc);
  await audit(prisma, "RECEIPT_SHARED", "Jornada", j.id, "supervisor", { channel: "whatsapp" });
  return noStore({ url: `https://wa.me/52${phone}?text=${encodeURIComponent(text)}` });
});
