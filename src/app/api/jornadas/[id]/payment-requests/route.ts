import { route, readJson, noStore } from "@/lib/http";
import { paymentRequestSchema } from "@/lib/validation/schemas";
import { createPaymentRequest } from "@/lib/payments/create-request";
import { toPaymentRequestDTO } from "@/lib/dto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// El monto NO viaja en el body: el servidor usa el monto aprobado y congelado.
export const POST = route<Ctx>({ mutation: true, limit: "paymentRequest" }, async (req, { params }) => {
  const { id } = await params;
  const body = paymentRequestSchema.parse(await readJson(req, 2_000));
  const { request, reused } = await createPaymentRequest(id, body.method, body.method === "PUSH" ? body.payerPhone : undefined);
  return noStore({ ...toPaymentRequestDTO(request), reused }, { status: reused ? 200 : 201 });
});
