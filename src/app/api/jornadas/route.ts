import { route, readJson, noStore, jsonWithEtag } from "@/lib/http";
import { toJornadaCardDTO } from "@/lib/dto";
import { jornadaCreateSchema } from "@/lib/validation/schemas";
import { boardVersion, createJornada, getJornada, listJornadas } from "@/lib/jornadas";
import { JORNADA_STATUS } from "@/lib/domain";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route({}, async (req) => {
  const status = req.nextUrl.searchParams.get("status") ?? undefined;
  const valid = status && (JORNADA_STATUS as readonly string[]).includes(status) ? status : undefined;
  const version = `${await boardVersion()}-${valid ?? "all"}`;
  if (req.headers.get("if-none-match") === `W/"${version}"`) return jsonWithEtag(req, null, version);
  const rows = await listJornadas(valid);
  return jsonWithEtag(req, rows.map(toJornadaCardDTO), version);
});

export const POST = route({ mutation: true }, async (req) => {
  const input = jornadaCreateSchema.parse(await readJson(req, 8_000));
  const j = await createJornada(input);
  return noStore(toJornadaCardDTO(await getJornada(j.id)), { status: 201 });
});
