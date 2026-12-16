import "server-only";
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

// Cifrado de PII en reposo (CLABE, teléfono) con AES-256-GCM.
// Formato: "v1:<iv b64url>:<tag b64url>:<ciphertext b64url>"

const VERSION = "v1";

function dataKey(): Buffer {
  return Buffer.from(env.DATA_ENCRYPTION_KEY, "base64");
}

function hmacKey(): Buffer {
  // Llave derivada e independiente para el HMAC de búsqueda de duplicados.
  return Buffer.from(hkdfSync("sha256", dataKey(), Buffer.alloc(0), "jornada-segura:lookup-hmac:v1", 32));
}

export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", dataKey(), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString("base64url"), tag.toString("base64url"), ct.toString("base64url")].join(":");
}

export function decrypt(payload: string): string {
  const [version, iv, tag, ct] = payload.split(":");
  if (version !== VERSION || !iv || !tag || !ct) throw new Error("Formato de cifrado desconocido");
  const decipher = createDecipheriv("aes-256-gcm", dataKey(), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ct, "base64url")), decipher.final()]).toString("utf8");
}

/** HMAC determinista para detectar duplicados sin guardar el valor en claro. */
export function lookupHash(value: string): string {
  return createHmac("sha256", hmacKey()).update(value).digest("base64url");
}

/** Token aleatorio de 128 bits (recibos). */
export function randomToken(bytes = 16): string {
  return randomBytes(bytes).toString("base64url");
}

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}
