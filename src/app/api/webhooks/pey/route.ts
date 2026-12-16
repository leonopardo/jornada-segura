import { NextResponse, after, type NextRequest } from "next/server";
import { env, runtimeFlags } from "@/lib/env";
import { ensurePragmas } from "@/lib/db";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/http";
import { verifyPeyWebhook } from "@/lib/webhooks/verify";
import { dispatchWebhook } from "@/lib/webhooks/handlers";
import { reconcilePayment } from "@/lib/payments/reconcile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY = 64 * 1024;

const reply = (status: number, body: Record<string, unknown>) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

// Webhook de Pey (RF-8, design §8.4). Público, firmado con Standard Webhooks.
export async function POST(req: NextRequest) {
  try {
    if (!rateLimit("webhook", clientIp(req)).ok) return reply(429, { ok: false });
    if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return reply(413, { ok: false });

    // Cuerpo crudo: la firma se calcula sobre los bytes exactos, antes de parsear.
    const raw = await req.text();
    if (raw.length > MAX_BODY) return reply(413, { ok: false });

    const v = verifyPeyWebhook(raw, req.headers, env.PEY_WEBHOOK_SECRET, runtimeFlags.isProd);
    if (!v.ok) {
      logger.warn("webhook.rejected", { reason: v.reason });
      if (v.reason === "MISSING_SECRET") logger.error("webhook.config", { msg: "PEY_WEBHOOK_SECRET no configurado en producción" });
      return reply(401, { ok: false });
    }
    if (!v.signed) logger.warn("webhook.unsigned.dev", { msg: "Webhook aceptado SIN firma (solo desarrollo)" });

    let payload: unknown;
    try {
      payload = JSON.parse(raw);
    } catch {
      return reply(400, { ok: false });
    }

    await ensurePragmas();
    const result = await dispatchWebhook(payload, v.webhookId);
    logger.info("webhook.processed", { outcome: result.outcome, type: (payload as { type?: string })?.type });

    if (result.outcome === "INVALID") return reply(400, { ok: false });
    if (result.outcome === "SETTLED") {
      const paymentId = result.paymentId;
      // Conciliación contra GET /transaction/{id} después de responder a Pey.
      after(async () => {
        try {
          // Pequeña espera para que la transacción esté disponible en la API de Pey.
          await new Promise((r) => setTimeout(r, 1500));
          await reconcilePayment(paymentId);
        } catch (e) {
          logger.warn("reconcile.after.failed", { error: e as Error });
        }
      });
    }
    return reply(200, { ok: true });
  } catch (e) {
    // Error transitorio (BD): 500 para que Pey reintente. Idempotencia garantiza que no se duplique.
    logger.error("webhook.error", { error: e as Error });
    return reply(500, { ok: false });
  }
}
