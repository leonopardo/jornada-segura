import { route, noStore } from "@/lib/http";
import { toJornadaCardDTO, toPaymentRequestDTO } from "@/lib/dto";
import { getJornada } from "@/lib/jornadas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>({}, async (_req, { params }) => {
  const { id } = await params;
  const j = await getJornada(id);
  return noStore({
    ...toJornadaCardDTO(j),
    paymentRequests: j.paymentRequests.map((r) => toPaymentRequestDTO(r, false)),
  });
});
