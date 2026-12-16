import { route, jsonWithEtag } from "@/lib/http";
import { computeKpis } from "@/lib/kpis";
import { boardVersion } from "@/lib/jornadas";
import { yyyymmddMX } from "@/lib/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route({}, async (req) => {
  // La versión incluye el día para que los KPIs "de hoy" se reinicien a medianoche CDMX.
  const version = `${await boardVersion()}-${yyyymmddMX()}`;
  if (req.headers.get("if-none-match") === `W/"${version}"`) return jsonWithEtag(req, null, version);
  return jsonWithEtag(req, await computeKpis(), version);
});
