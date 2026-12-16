"use client";

// Reduce la foto en el navegador antes de subirla: las cámaras de celular generan fácilmente
// fotos de 4-8 MB, por encima del límite de 3 MB. Dibujar en canvas también descarta EXIF/GPS
// en el dispositivo; el servidor de todos modos re-codifica con sharp (defensa en profundidad).

const MAX_SIDE = 1600;

export async function prepareEvidenceImage(file: File, maxBytes: number): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (blob && blob.size > 0 && blob.size <= maxBytes) return blob;
  } catch {
    // Formato que el navegador no decodifica: se intenta con el archivo original.
  }
  if (file.size <= maxBytes) return file;
  throw new Error("La foto es demasiado grande. Toma otra o elige una de menor tamaño.");
}
