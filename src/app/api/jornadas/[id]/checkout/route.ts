import { route, noStore, ApiError } from "@/lib/http";
import { checkoutSchema } from "@/lib/validation/schemas";
import { checkoutJornada } from "@/lib/jornadas";
import { MAX_EVIDENCE_BYTES, saveEvidence } from "@/lib/evidence";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>({ mutation: true, limit: "upload" }, async (req, { params }) => {
  const { id } = await params;
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_EVIDENCE_BYTES + 64_000) throw new ApiError(413, "TOO_LARGE", "La foto supera 3 MB.");

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new ApiError(400, "BAD_FORM", "Formulario inválido.");
  }
  const unitsRaw = form.get("unitsDone");
  const input = checkoutSchema.parse({
    checkOutAt: form.get("checkOutAt"),
    closingNote: form.get("closingNote"),
    unitsDone: typeof unitsRaw === "string" && unitsRaw !== "" ? unitsRaw : undefined,
  });

  const file = form.get("evidence");
  const evidence = file instanceof File && file.size > 0 ? await saveEvidence(file) : undefined;
  const result = await checkoutJornada(id, { ...input, evidence });
  return noStore(result);
});
