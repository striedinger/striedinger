import type { WatermarkLogo } from "./types";

export const watermarkLogoTypes = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
const maximumLogoBytes = 5 * 1024 * 1024;
const maximumSourceEdge = 4096;
const storedLogoEdge = 512;

export async function loadWatermarkLogo(file: File): Promise<WatermarkLogo | null> {
  if (!watermarkLogoTypes.includes(file.type) || file.size > maximumLogoBytes) return null;
  const sourceUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = sourceUrl;
    await image.decode();
    const { naturalHeight, naturalWidth } = image;
    if (!naturalWidth || !naturalHeight) return null;
    if (naturalWidth > maximumSourceEdge || naturalHeight > maximumSourceEdge) return null;
    const scale = Math.min(1, storedLogoEdge / Math.max(naturalWidth, naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(naturalHeight * scale));
    canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(function encodePng(resolve) {
      canvas.toBlob(resolve, "image/png");
    });
    if (!blob) return null;
    return { blob, height: canvas.height, id: crypto.randomUUID(), width: canvas.width };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}
