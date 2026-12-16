import { route, jsonWithEtag } from "@/lib/http";
import { listPayments, paymentFilter, toPaymentRowDTO } from "@/lib/accounting/query";
import { boardVersion } from "@/lib/jornadas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route({}, async (req) => {
  const params = req.nextUrl.searchParams;
  const version = `${await boardVersion()}-${params.toString()}`.replace(/[^A-Za-z0-9\-=&_]/g, "");
  if (req.headers.get("if-none-match") === `W/"${version}"`) return jsonWithEtag(req, null, version);
  const rows = await listPayments(paymentFilter(params));
  return jsonWithEtag(req, rows.map(toPaymentRowDTO), version);
});
