import { route, noStore } from "@/lib/http";
import { toWorkerDTO } from "@/lib/dto";
import { refreshBankAccount } from "@/lib/workers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>({ mutation: true, limit: "bankRefresh" }, async (_req, { params }) => {
  const { id } = await params;
  return noStore(toWorkerDTO(await refreshBankAccount(id)));
});
