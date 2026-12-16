import { z } from "zod";
import { route, readJson, noStore } from "@/lib/http";
import { assertSimulatorEnabled, simulatePayment } from "@/lib/simulator";
import { parseMXNToCents } from "@/lib/money";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  paymentRequestId: z.string().min(1).max(40),
  amountOverride: z.union([z.string(), z.number()]).optional().nullable(),
});

export const POST = route({ mutation: true, limit: "demo" }, async (req) => {
  assertSimulatorEnabled();
  const body = schema.parse(await readJson(req, 1_000));
  const override = body.amountOverride != null && body.amountOverride !== "" ? parseMXNToCents(body.amountOverride) ?? undefined : undefined;
  return noStore(await simulatePayment(body.paymentRequestId, override));
});
