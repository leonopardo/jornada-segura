// Sesión del supervisor: JWT HS256 en cookie HttpOnly. Compatible con Edge (middleware) y Node.
// No importa env.ts para poder usarse en middleware; lee SESSION_SECRET directamente.
import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "js_session";
export const SESSION_TTL_SEC = 8 * 60 * 60;

function key(): Uint8Array {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET no configurado");
  return new TextEncoder().encode(s);
}

export async function createSessionToken(): Promise<string> {
  return new SignJWT({ role: "supervisor" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("supervisor")
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SEC}s`)
    .setIssuer("jornada-segura")
    .setAudience("jornada-segura")
    .sign(key());
}

export async function verifySessionToken(token: string | undefined | null): Promise<boolean> {
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, key(), {
      algorithms: ["HS256"],
      issuer: "jornada-segura",
      audience: "jornada-segura",
    });
    return payload.sub === "supervisor";
  } catch {
    return false;
  }
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_TTL_SEC,
  };
}
