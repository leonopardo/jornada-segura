import "server-only";
import { createHash } from "node:crypto";
import { Webhook } from "standardwebhooks";

// Verificación de webhooks de Pey con Standard Webhooks (HMAC-SHA256 sobre "id.timestamp.body").
// Política: en producción, sin secreto → se rechaza todo (fail-closed).

export type VerifyResult =
  | { ok: true; webhookId: string; signed: boolean }
  | { ok: false; reason: "MISSING_SECRET" | "MISSING_HEADERS" | "BAD_SIGNATURE" };

export function verifyPeyWebhook(
  rawBody: string,
  headers: { get(name: string): string | null },
  secret: string | undefined,
  isProd: boolean,
): VerifyResult {
  const id = headers.get("webhook-id");
  const timestamp = headers.get("webhook-timestamp");
  const signature = headers.get("webhook-signature");

  if (!secret) {
    if (isProd) return { ok: false, reason: "MISSING_SECRET" };
    // Desarrollo sin secreto: se acepta con advertencia (el caller lo registra).
    const devId = id ?? `dev-${createHash("sha256").update(rawBody).digest("hex").slice(0, 32)}`;
    return { ok: true, webhookId: devId, signed: false };
  }

  if (!id || !timestamp || !signature) return { ok: false, reason: "MISSING_HEADERS" };
  try {
    // La librería oficial valida tolerancia de timestamp (±5 min) y compara en tiempo constante.
    new Webhook(secret).verify(rawBody, {
      "webhook-id": id,
      "webhook-timestamp": timestamp,
      "webhook-signature": signature,
    });
    return { ok: true, webhookId: id, signed: true };
  } catch {
    return { ok: false, reason: "BAD_SIGNATURE" };
  }
}
