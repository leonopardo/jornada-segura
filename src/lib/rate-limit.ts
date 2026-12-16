import "server-only";

// Rate limit de ventana fija en memoria (una sola instancia en Railway).

interface Bucket {
  count: number;
  resetAt: number;
}

const g = globalThis as unknown as { __rl?: Map<string, Bucket> };
const buckets = (g.__rl ??= new Map<string, Bucket>());

export const LIMITS = {
  login: { max: 5, windowMs: 15 * 60_000 },
  paymentRequest: { max: 10, windowMs: 60_000 },
  workerCreate: { max: 20, windowMs: 60_000 },
  bankRefresh: { max: 20, windowMs: 60_000 },
  upload: { max: 30, windowMs: 60_000 },
  verify: { max: 20, windowMs: 60_000 },
  demo: { max: 10, windowMs: 60_000 },
  linkIssue: { max: 30, windowMs: 60_000 },
  // Enlace público de evidencia: por IP holgado (las redes móviles comparten IP vía CGNAT,
  // p. ej. una cuadrilla entera en el mismo evento) y por jornada estricto.
  publicEvidence: { max: 60, windowMs: 10 * 60_000 },
  publicEvidenceJornada: { max: 8, windowMs: 10 * 60_000 },
  webhook: { max: 300, windowMs: 60_000 },
} as const;

export type LimitName = keyof typeof LIMITS;

export function rateLimit(name: LimitName, key: string): { ok: boolean; retryAfterSec: number } {
  const { max, windowMs } = LIMITS[name];
  const now = Date.now();
  const id = `${name}:${key}`;
  let b = buckets.get(id);
  if (!b || b.resetAt <= now) {
    b = { count: 0, resetAt: now + windowMs };
    buckets.set(id, b);
  }
  b.count++;
  if (buckets.size > 10_000) {
    for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
  }
  return { ok: b.count <= max, retryAfterSec: Math.ceil((b.resetAt - now) / 1000) };
}

export function resetRateLimit(name: LimitName, key: string) {
  buckets.delete(`${name}:${key}`);
}
