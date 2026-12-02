import { canvasToBlob, loadImageBitmap } from "../../../../../../lib/tools/images";

/** An image ready to embed in a PDF: JPEG bytes are placed as they are, without decoding. */
export interface PreparedImage {
  bytes: Uint8Array;
  format: "jpeg" | "png";
}

/** Larger images are scaled down so decoding them does not exhaust a phone's memory. */
const maximumPixels = 40_000_000;

/** The image files `prepareImage` reads, for a file input's `accept`. */
export const acceptedImageTypes =
  "image/jpeg,image/png,image/webp,image/gif,image/avif,image/heic,image/heif,.heic,.heif,.avif";

function isJpeg(file: File) {
  return file.type === "image/jpeg" || /\.jpe?g$/i.test(file.name);
}

function isPng(file: File) {
  return file.type === "image/png" || /\.png$/i.test(file.name);
}

function isHeic(file: File) {
  return (
    file.type === "image/heic" || file.type === "image/heif" || /\.(?:heic|heif)$/i.test(file.name)
  );
}

/** Whether a file looks like an image this tool can read. */
export function isSupportedImage(file: File) {
  return file.type.startsWith("image/") || /\.(?:heic|heif|avif)$/i.test(file.name);
}

async function isUpright(file: File) {
  try {
    const { orientation } = await import("exifr");
    const value = await orientation(file);
    return value === undefined || value === 1;
  } catch {
    return true;
  }
}

async function decodeImage(file: File): Promise<ImageBitmap> {
  if (isHeic(file)) {
    const { heicTo } = await import("heic-to/next");
    return heicTo({ blob: file, type: "bitmap" });
  }
  return loadImageBitmap(file);
}

/**
 * Turns an image file into JPEG or PNG bytes for a PDF. Upright JPEGs and PNGs are used as
 * they are unless `jpegQuality` asks to re-encode them as smaller JPEGs. Other formats (HEIC,
 * WebP, GIF's first frame, AVIF) and rotated JPEGs are decoded and encoded again.
 */
export async function prepareImage(
  file: File,
  jpegQuality: number | undefined,
): Promise<PreparedImage> {
  if (jpegQuality === undefined) {
    if (isJpeg(file) && (await isUpright(file))) {
      return { bytes: new Uint8Array(await file.arrayBuffer()), format: "jpeg" };
    }
    if (isPng(file)) return { bytes: new Uint8Array(await file.arrayBuffer()), format: "png" };
  }
  const bitmap = await decodeImage(file);
  try {
    const scale = Math.min(1, Math.sqrt(maximumPixels / (bitmap.width * bitmap.height)));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas =
      typeof OffscreenCanvas === "function"
        ? new OffscreenCanvas(width, height)
        : Object.assign(document.createElement("canvas"), { height, width });
    const context = canvas.getContext("2d") as CanvasRenderingContext2D | null;
    if (!context) throw new Error("Canvas is unavailable in this browser.");
    const outputJpeg = jpegQuality !== undefined || isJpeg(file) || isHeic(file);
    if (outputJpeg) {
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, width, height);
    }
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await canvasToBlob(
      canvas,
      outputJpeg ? "image/jpeg" : "image/png",
      outputJpeg ? (jpegQuality ?? 0.92) : undefined,
    );
    canvas.width = 0;
    canvas.height = 0;
    return { bytes: new Uint8Array(await blob.arrayBuffer()), format: outputJpeg ? "jpeg" : "png" };
  } finally {
    bitmap.close();
  }
}
