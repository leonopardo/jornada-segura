import { route, readJson, noStore } from "@/lib/http";
import { approveSchema } from "@/lib/validation/schemas";
import { approveJornada } from "@/lib/jornadas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>({ mutation: true }, async (req, { params }) => {
  const { id } = await params;
  await approveJornada(id, approveSchema.parse(await readJson(req, 4_000)));
  return noStore({ ok: true });
});
