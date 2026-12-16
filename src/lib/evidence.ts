import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { env } from "@/lib/env";
import { randomToken } from "@/lib/crypto";
import { ApiError } from "@/lib/http";

// Evidencias fotográficas: validación por magic bytes, re-codificación con sharp
// (elimina EXIF/GPS y cualquier payload incrustado) y almacenamiento privado.

export const MAX_EVIDENCE_BYTES = 3 * 1024 * 1024;
const FILE_RE = /^[A-Za-z0-9_-]{22}\.jpg$/;

export function sniffImage(buf: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

function dir(): string {
  return path.resolve(env.EVIDENCE_DIR);
}

export async function saveEvidence(file: File): Promise<{ fileName: string; mime: string }> {
  if (file.size > MAX_EVIDENCE_BYTES) throw new ApiError(413, "TOO_LARGE", "La foto supera 3 MB.");
  const input = Buffer.from(await file.arrayBuffer());
  if (input.length > MAX_EVIDENCE_BYTES) throw new ApiError(413, "TOO_LARGE", "La foto supera 3 MB.");
  if (!sniffImage(input)) throw new ApiError(415, "BAD_IMAGE", "Solo se aceptan fotos JPEG, PNG o WebP.");

  let output: Buffer;
  try {
    output = await sharp(input, { limitInputPixels: 40_000_000, failOn: "error" })
      .rotate() // aplica la orientación EXIF antes de descartar metadatos
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 80, mozjpeg: true }) // sharp NO copia metadatos salvo withMetadata()
      .toBuffer();
  } catch {
    throw new ApiError(415, "BAD_IMAGE", "No se pudo procesar la imagen.");
  }

  const fileName = `${randomToken(16)}.jpg`;
  await mkdir(dir(), { recursive: true, mode: 0o700 });
  await writeFile(path.join(dir(), fileName), output, { mode: 0o600, flag: "wx" });
  return { fileName, mime: "image/jpeg" };
}

export async function readEvidence(fileName: string): Promise<Buffer> {
  if (!FILE_RE.test(fileName)) throw new ApiError(404, "NOT_FOUND", "No encontrado.");
  return readFile(path.join(dir(), fileName));
}
