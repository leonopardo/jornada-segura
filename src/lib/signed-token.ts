import "server-only";
import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

// Enlaces públicos firmados con HMAC-SHA256 (sin estado en BD).
// Cada token está ligado a un PROPÓSITO y a un SUJETO (p. ej. jornadaId) y tiene expiración,
// así que un token de evidencia no sirve para otra jornada ni para otro propósito.
// La llave se deriva de SESSION_SECRET con HKDF: es independiente de la que firma la cookie de sesión.
//
// Formato: "<exp en segundos, base36>.<HMAC base64url de 43 caracteres>"

export type LinkPurpose = "evidence";

export const EVIDENCE_LINK_TTL_SEC = 24 * 60 * 60;

const VERSION = "v1";
const TOKEN_RE = /^([0-9a-z]{1,10})\.([A-Za-z0-9_-]{43})$/;

function key(): Buffer {
  return Buffer.from(
    hkdfSync("sha256", Buffer.from(env.SESSION_SECRET, "utf8"), Buffer.alloc(0), "jornada-segura:signed-link:v1", 32),
  );
}

function mac(purpose: LinkPurpose, subject: string, exp: number): Buffer {
  if (subject.includes("|")) throw new Error("Sujeto inválido");
  return createHmac("sha256", key()).update(`${VERSION}|${purpose}|${subject}|${exp}`).digest();
}

export function signLinkToken(
  purpose: LinkPurpose,
  subject: string,
  ttlSec: number,
  now = Date.now(),
): { token: string; expiresAt: Date } {
  const exp = Math.floor(now / 1000) + ttlSec;
  return {
    token: `${exp.toString(36)}.${mac(purpose, subject, exp).toString("base64url")}`,
    expiresAt: new Date(exp * 1000),
  };
}

export function verifyLinkToken(
  purpose: LinkPurpose,
  subject: string,
  token: string | null | undefined,
  now = Date.now(),
): boolean {
  if (!token || token.length > 64 || !subject || subject.length > 64 || subject.includes("|")) return false;
  const m = TOKEN_RE.exec(token);
  if (!m) return false;
  const exp = parseInt(m[1]!, 36);
  if (!Number.isSafeInteger(exp) || exp * 1000 <= now) return false;
  const given = Buffer.from(m[2]!, "base64url");
  const expected = mac(purpose, subject, exp);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
