import { route, readJson, noStore } from "@/lib/http";
import { reasonSchema } from "@/lib/validation/schemas";
import { rejectJornada } from "@/lib/jornadas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>({ mutation: true }, async (req, { params }) => {
  const { id } = await params;
  const { reason } = reasonSchema.parse(await readJson(req, 2_000));
  await rejectJornada(id, reason);
  return noStore({ ok: true });
});
