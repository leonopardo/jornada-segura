import { afterEach, describe, expect, it, vi } from "vitest";
import {
  __setPeyFetch,
  buildConcept,
  createCodiPush,
  createCodiQr,
  fromPeyAmount,
  getTransaction,
  PeyError,
  registerBankAccount,
  resolveDestination,
  toPeyAmount,
} from "@/lib/pey";

type Call = { url: string; init: RequestInit };

function mockFetch(status: number, body: unknown) {
  const calls: Call[] = [];
  const fn = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  });
  __setPeyFetch(fn);
  return { calls, fn };
}

afterEach(() => __setPeyFetch(null));

describe("utilidades", () => {
  it("convierte montos sin errores de punto flotante", () => {
    expect(toPeyAmount(1)).toBe(0.01);
    expect(toPeyAmount(123456)).toBe(1234.56);
    expect(toPeyAmount(65000)).toBe(650);
    expect(fromPeyAmount(0.01)).toBe(1);
    expect(fromPeyAmount(1234.56)).toBe(123456);
    expect(fromPeyAmount(0.1 + 0.2)).toBe(30);
  });

  it("concepto ASCII, ≤ 40 caracteres y sin acentos", () => {
    const c = buildConcept("JS-000123", "Capitán de meseros con nombre larguísimo extra");
    expect(c.length).toBeLessThanOrEqual(40);
    expect(c.startsWith("JS-000123 Capitan")).toBe(true);
    expect(/^[\x20-\x7E]+$/.test(c)).toBe(true);
  });

  it("envía bankAccountId solo con cuenta ACTIVE", () => {
    expect(resolveDestination({ bankAccountStatus: "ACTIVE", peyBankAccountId: "01ABC" })).toEqual({ bankAccountId: "01ABC", destination: "WORKER_ACCOUNT" });
    expect(resolveDestination({ bankAccountStatus: "PENDING_BANXICO", peyBankAccountId: "01ABC" })).toEqual({ destination: "CONCENTRADORA" });
    expect(resolveDestination({ bankAccountStatus: "ACTIVE", peyBankAccountId: null })).toEqual({ destination: "CONCENTRADORA" });
  });
});

describe("POST /codi/qr", () => {
  it("manda el body exacto con Bearer y sin bankAccountId en fallback", async () => {
    const { calls } = mockFetch(201, { id: "35f8361d2b", qrString: "{\"TYP\":20}" });
    const r = await createCodiQr({ amountCents: 1, concept: "JS-000001 Prueba", numRef: "42" });
    expect(r).toEqual({ codiQrId: "35f8361d2b", qrString: "{\"TYP\":20}" });
    expect(calls[0]!.url).toBe("https://api.pey.mx/codi/qr");
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer test-api-key-not-real");
    expect(headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({ amount: 0.01, concept: "JS-000001 Prueba", expiration: 600, numRef: "42" });
    expect(calls[0]!.init.redirect).toBe("error");
  });

  it("incluye bankAccountId cuando se proporciona", async () => {
    const { calls } = mockFetch(201, { id: "x1", qrString: "q" });
    await createCodiQr({ amountCents: 65000, concept: "JS-1 Mesero", numRef: "1", bankAccountId: "01JBAV" });
    expect(JSON.parse(calls[0]!.init.body as string).bankAccountId).toBe("01JBAV");
  });

  it("valida numRef y concepto antes de llamar a Pey", async () => {
    const { fn } = mockFetch(201, { id: "x", qrString: "q" });
    await expect(createCodiQr({ amountCents: 1, concept: "x", numRef: "12345678" })).rejects.toThrow(/numRef/);
    await expect(createCodiQr({ amountCents: 0, concept: "x", numRef: "1" })).rejects.toThrow();
    expect(fn).not.toHaveBeenCalled();
  });

  it.each([
    [400, "BAD_REQUEST"],
    [429, "RATE_LIMITED"],
    [500, "SERVER"],
    [503, "UNAVAILABLE"],
  ])("mapea HTTP %i a %s sin reintentar", async (status, kind) => {
    const { fn } = mockFetch(status, { message: "error" });
    const err = await createCodiQr({ amountCents: 1, concept: "x", numRef: "1" }).catch((e) => e);
    expect(err).toBeInstanceOf(PeyError);
    expect((err as PeyError).kind).toBe(kind);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("respuesta inesperada → INVALID_RESPONSE", async () => {
    mockFetch(201, { nope: true });
    const err = await createCodiQr({ amountCents: 1, concept: "x", numRef: "1" }).catch((e) => e);
    expect((err as PeyError).kind).toBe("INVALID_RESPONSE");
  });

  it("timeout → TIMEOUT", async () => {
    __setPeyFetch(async () => {
      const e = new Error("t");
      e.name = "TimeoutError";
      throw e;
    });
    const err = await createCodiQr({ amountCents: 1, concept: "x", numRef: "1" }).catch((e) => e);
    expect((err as PeyError).kind).toBe("TIMEOUT");
  });
});

describe("POST /codi/pn", () => {
  it("envía phoneNumber del pagador y expiration ≥ 360", async () => {
    const { calls } = mockFetch(200, { transactionId: "01TX", codiId: "12345678901234567890" });
    const r = await createCodiPush({ amountCents: 1, phoneNumber: "5512345678", concept: "JS-1", numRef: "7" });
    expect(r.transactionId).toBe("01TX");
    expect(calls[0]!.url).toBe("https://api.pey.mx/codi/pn");
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({ amount: 0.01, phoneNumber: "5512345678", concept: "JS-1", expiration: 600, numRef: "7" });
  });

  it("rechaza teléfono inválido sin llamar a Pey", async () => {
    const { fn } = mockFetch(200, {});
    await expect(createCodiPush({ amountCents: 1, phoneNumber: "123", concept: "x", numRef: "1" })).rejects.toThrow();
    expect(fn).not.toHaveBeenCalled();
  });
});

describe("registerBankAccount", () => {
  it("modo demo no llama a Pey y queda PENDING_BANXICO", async () => {
    const { fn } = mockFetch(200, {});
    const r = await registerBankAccount({ workerRef: "abc", name: "Juan", clabe: "012180015826225713", isDemo: true });
    expect(r).toEqual({ bankAccountStatus: "PENDING_BANXICO", outcome: "SKIPPED_DEMO" });
    expect(fn).not.toHaveBeenCalled();
  });

  it("registra y mapea PENDING → PENDING_BANXICO, con entity PERSON y alias sin PII", async () => {
    const { calls } = mockFetch(200, { id: "01JBAV", codiStatus: "PENDING" });
    const r = await registerBankAccount({ workerRef: "abc123", name: "Juan Pérez", clabe: "012180015826225713", isDemo: false });
    expect(r.bankAccountStatus).toBe("PENDING_BANXICO");
    expect(r.peyBankAccountId).toBe("01JBAV");
    const body = JSON.parse(calls[0]!.init.body as string);
    expect(body).toEqual({ alias: "js-w-abc123", name: "Juan Pérez", clabe: "012180015826225713", entity: "PERSON" });
  });

  it("ACTIVE → ACTIVE; error de Pey → NOT_REGISTERED sin lanzar", async () => {
    mockFetch(200, { id: "01X", codiStatus: "ACTIVE" });
    expect((await registerBankAccount({ workerRef: "a", name: "A", clabe: "012180015826225713", isDemo: false })).bankAccountStatus).toBe("ACTIVE");
    mockFetch(400, { message: "CLABE inválida" });
    const r = await registerBankAccount({ workerRef: "a", name: "A", clabe: "012180015826225713", isDemo: false });
    expect(r.bankAccountStatus).toBe("NOT_REGISTERED");
    expect(r.outcome).toBe("FAILED");
  });
});

describe("GET /transaction/{id}", () => {
  it("parsea la transacción", async () => {
    const { calls } = mockFetch(200, { id: "01TX", status: "PAID", amount: 0.01, amountBreakdown: { base: 0.01, tip: 0, fee: 0 }, paymentMethod: "CODI" });
    const t = await getTransaction("01TX");
    expect(t.status).toBe("PAID");
    expect(calls[0]!.url).toBe("https://api.pey.mx/transaction/01TX");
    expect(calls[0]!.init.method).toBe("GET");
  });
});
