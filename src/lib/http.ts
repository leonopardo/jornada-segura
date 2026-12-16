import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";
import { logger } from "@/lib/logger";
import { rateLimit, type LimitName } from "@/lib/rate-limit";
import { PeyError } from "@/lib/pey";
import { ensurePragmas } from "@/lib/db";

// Helpers de Route Handlers: errores genéricos, sesión, Origin y rate limit.

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    public readonly userMessage: string,
    public readonly extraHeaders?: Record<string, string>,
  ) {
    super(code);
  }
}

export const notFound = () => new ApiError(404, "NOT_FOUND", "No encontrado.");
export const conflict = (msg: string) => new ApiError(409, "CONFLICT", msg);
export const unprocessable = (msg: string) => new ApiError(422, "VALIDATION", msg);

export function jsonError(status: number, code: string, message: string, headers?: Record<string, string>) {
  return NextResponse.json({ error: { code, message } }, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

export function clientIp(req: NextRequest): string {
  const xff = req.headers.get("x-forwarded-for");
  return (xff?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local").slice(0, 64);
}

export async function requireSession(req: NextRequest) {
  // Defensa en profundidad: el middleware ya valida, pero cada handler vuelve a verificar.
  const ok = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (!ok) throw new ApiError(401, "UNAUTHORIZED", "Inicia sesión para continuar.");
}

export function assertSameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host) throw new ApiError(403, "BAD_ORIGIN", "Solicitud rechazada.");
  try {
    if (new URL(origin).host !== host) throw new Error();
  } catch {
    throw new ApiError(403, "BAD_ORIGIN", "Solicitud rechazada.");
  }
}

export function enforceRateLimit(name: LimitName, req: NextRequest) {
  const r = rateLimit(name, clientIp(req));
  if (!r.ok) {
    throw new ApiError(429, "RATE_LIMITED", "Demasiadas solicitudes. Espera un momento.", {
      "Retry-After": String(r.retryAfterSec),
    });
  }
}

type Handler<C> = (req: NextRequest, ctx: C) => Promise<Response>;

interface Options {
  auth?: boolean; // por defecto true
  mutation?: boolean; // verifica Origin
  limit?: LimitName;
}

/** Envuelve un handler con sesión, Origin, rate limit y manejo de errores genérico. */
export function route<C = unknown>(opts: Options, handler: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    try {
      await ensurePragmas();
      if (opts.auth !== false) await requireSession(req);
      if (opts.mutation) assertSameOrigin(req);
      if (opts.limit) enforceRateLimit(opts.limit, req);
      return await handler(req, ctx);
    } catch (e) {
      return toErrorResponse(e, req);
    }
  };
}

export function toErrorResponse(e: unknown, req?: NextRequest): Response {
  if (e instanceof ApiError) return jsonError(e.status, e.code, e.userMessage, e.extraHeaders);
  if (e instanceof ZodError) {
    const first = e.issues[0];
    return jsonError(422, "VALIDATION", first?.message ?? "Datos inválidos.");
  }
  if (e instanceof PeyError) {
    const status = e.kind === "RATE_LIMITED" ? 429 : e.kind === "UNAVAILABLE" ? 503 : 502;
    return jsonError(status, `PEY_${e.kind}`, e.userMessage);
  }
  logger.error("api.unhandled", { path: req?.nextUrl.pathname, error: e as Error });
  return jsonError(500, "INTERNAL", "Ocurrió un error inesperado. Intenta de nuevo.");
}

export async function readJson(req: NextRequest, maxBytes = 32_000): Promise<unknown> {
  const text = await req.text();
  if (text.length > maxBytes) throw new ApiError(413, "TOO_LARGE", "Solicitud demasiado grande.");
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError(400, "BAD_JSON", "JSON inválido.");
  }
}

/** Respuesta JSON con ETag: devuelve 304 si el cliente ya tiene la versión. */
export function jsonWithEtag(req: NextRequest, data: unknown, version: string): Response {
  const etag = `W/"${version}"`;
  if (req.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers: { ETag: etag, "Cache-Control": "private, no-cache" } });
  }
  return NextResponse.json(data, { headers: { ETag: etag, "Cache-Control": "private, no-cache" } });
}

export function noStore(data: unknown, init?: { status?: number }) {
  return NextResponse.json(data, { status: init?.status ?? 200, headers: { "Cache-Control": "no-store" } });
}
