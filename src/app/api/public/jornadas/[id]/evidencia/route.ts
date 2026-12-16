import { route, noStore, ApiError, conflict, readFormDataLimited, unprocessable } from "@/lib/http";
import { prisma } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { verifyLinkToken } from "@/lib/signed-token";
import { publicEvidenceSchema } from "@/lib/validation/schemas";
import { checkoutJornada } from "@/lib/jornadas";
import { MAX_EVIDENCE_BYTES, saveEvidence } from "@/lib/evidence";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const INVALID_LINK = () =>
  new ApiError(404, "INVALID_LINK", "El enlace no es válido o ya venció. Pide uno nuevo a tu supervisor.");

// Cierre de jornada desde el celular del trabajador (sin sesión).
// Autorización: token HMAC con propósito "evidence" ligado a este jornadaId.
// El middleware exige además Origin propio (anti-CSRF) en este POST.
export const POST = route<Ctx>({ auth: false, mutation: true, limit: "publicEvidence" }, async (req, { params }) => {
  const { id } = await params;
  // 1) Token antes de tocar la BD o leer el cuerpo
  if (!verifyLinkToken("evidence", id, req.nextUrl.searchParams.get("t"))) throw INVALID_LINK();

  const perJornada = rateLimit("publicEvidenceJornada", id);
  if (!perJornada.ok) {
    throw new ApiError(429, "RATE_LIMITED", "Demasiados intentos. Espera unos minutos.", { "Retry-After": String(perJornada.retryAfterSec) });
  }

  // 2) Estado: solo jornadas en curso aceptan evidencia
  const jornada = await prisma.jornada.findUnique({ where: { id }, select: { status: true, payType: true } });
  if (!jornada) throw INVALID_LINK();
  if (jornada.status !== "EN_CURSO") {
    throw conflict("Esta jornada ya no acepta evidencia: tu salida ya fue registrada o la jornada fue cancelada.");
  }

  // 3) Cuerpo con tope estricto, validado antes de guardar la foto (evita archivos huérfanos)
  const form = await readFormDataLimited(req, MAX_EVIDENCE_BYTES + 64_000);
  const unitsRaw = form.get("unitsDone");
  const input = publicEvidenceSchema.parse({
    closingNote: form.get("closingNote") ?? undefined,
    unitsDone: typeof unitsRaw === "string" && unitsRaw.trim() !== "" ? unitsRaw : undefined,
  });
  if (jornada.payType === "DESTAJO" && input.unitsDone === undefined) throw unprocessable("Captura cuántas unidades realizaste.");

  // 4) Mismo sanitizador de imagen que el cierre del supervisor (magic bytes + sharp sin EXIF/GPS)
  const file = form.get("evidence");
  const evidence = file instanceof File && file.size > 0 ? await saveEvidence(file) : undefined;

  // 5) Misma lógica de cierre: analizador de cumplimiento + transición condicional a EVIDENCIA_SUBIDA.
  //    La hora de salida es la del servidor: el trabajador no puede fijarla.
  const checkOutAt = new Date();
  await checkoutJornada(id, { checkOutAt, closingNote: input.closingNote, unitsDone: input.unitsDone, evidence }, "worker-link");

  // Al trabajador no se le expone el resultado del analizador: lo revisa el supervisor.
  return noStore({ ok: true, checkOutAt: checkOutAt.toISOString(), hasPhoto: !!evidence });
});
