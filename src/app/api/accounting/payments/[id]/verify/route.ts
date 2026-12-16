import { route, noStore } from "@/lib/http";
import { reconcilePayment } from "@/lib/payments/reconcile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>({ mutation: true, limit: "verify" }, async (_req, { params }) => {
  const { id } = await params;
  return noStore({ reconciliationStatus: await reconcilePayment(id) });
});
