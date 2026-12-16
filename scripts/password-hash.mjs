// Formato compartido con src/lib/password.ts: scrypt:N:r:p:<salt b64url>:<hash b64url>
// (Sin "$": Next.js expande variables con "$" dentro de .env y corrompería el hash.)
import { randomBytes, scryptSync } from "node:crypto";

export const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32 };

export function hashPassword(password) {
  if (typeof password !== "string" || password.length < 10) {
    throw new Error("La contraseña debe tener al menos 10 caracteres.");
  }
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return ["scrypt", SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString("base64url"), hash.toString("base64url")].join(":");
}
