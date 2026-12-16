import { describe, expect, it } from "vitest";
import { Webhook } from "standardwebhooks";
import { randomBytes } from "node:crypto";
import { verifyPeyWebhook } from "@/lib/webhooks/verify";

const secret = "whsec_" + randomBytes(24).toString("base64"); // scan-secrets-ignore
const body = JSON.stringify({ type: "codi.qr.payment_received", amount: 0.01, transactionId: "01TX" });

function headersFor(id: string, ts: Date, payload = body, s = secret) {
  const sig = new Webhook(s).sign(id, ts, payload);
  const h = new Headers({ "webhook-id": id, "webhook-timestamp": String(Math.floor(ts.getTime() / 1000)), "webhook-signature": sig });
  return h;
}

describe("Standard Webhooks", () => {
  it("acepta una firma válida", () => {
    const r = verifyPeyWebhook(body, headersFor("msg_1", new Date()), secret, true);
    expect(r).toEqual({ ok: true, webhookId: "msg_1", signed: true });
  });

  it("rechaza cuerpo alterado", () => {
    const h = headersFor("msg_2", new Date());
    const r = verifyPeyWebhook(body.replace("0.01", "9999"), h, secret, true);
    expect(r).toEqual({ ok: false, reason: "BAD_SIGNATURE" });
  });

  it("rechaza firma con otro secreto", () => {
    const other = "whsec_" + randomBytes(24).toString("base64"); // scan-secrets-ignore
    const r = verifyPeyWebhook(body, headersFor("msg_3", new Date(), body, other), secret, true);
    expect(r.ok).toBe(false);
  });

  it("rechaza timestamp vencido (> 5 min)", () => {
    const r = verifyPeyWebhook(body, headersFor("msg_4", new Date(Date.now() - 10 * 60_000)), secret, true);
    expect(r).toEqual({ ok: false, reason: "BAD_SIGNATURE" });
  });

  it("rechaza si faltan headers", () => {
    const r = verifyPeyWebhook(body, new Headers({ "webhook-id": "x" }), secret, true);
    expect(r).toEqual({ ok: false, reason: "MISSING_HEADERS" });
  });

  it("producción sin secreto → fail-closed", () => {
    const r = verifyPeyWebhook(body, headersFor("msg_5", new Date()), undefined, true);
    expect(r).toEqual({ ok: false, reason: "MISSING_SECRET" });
  });

  it("desarrollo sin secreto → acepta marcado como no firmado", () => {
    const r = verifyPeyWebhook(body, new Headers(), undefined, false);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.signed).toBe(false);
  });
});
