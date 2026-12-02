import { addFileNameSuffix, replaceExtension } from "../../../../../../lib/tools/file-names";
import {
  canvasToBlob,
  getImageExtension,
  type CanvasImageType,
} from "../../../../../../lib/tools/images";
import { createCanvas, getContext2d } from "./canvas";

export interface ImageExportSettings {
  format: CanvasImageType;
  /** From 1 to 100; used by JPEG and WebP. */
  quality: number;
}

export const defaultExportSettings: ImageExportSettings = { format: "image/png", quality: 92 };

export const exportFormatOptions = [
  { value: "image/png", label: "PNG" },
  { value: "image/jpeg", label: "JPEG" },
  { value: "image/webp", label: "WebP" },
] as const satisfies readonly { label: string; value: CanvasImageType }[];

/** Encodes a canvas, flattening transparency onto white for JPEG, which has no alpha. */
export function encodeCanvas(canvas: HTMLCanvasElement, settings: ImageExportSettings) {
  if (settings.format === "image/png") return canvasToBlob(canvas, "image/png");
  let source = canvas;
  if (settings.format === "image/jpeg") {
    source = createCanvas(canvas.width, canvas.height);
    const context = getContext2d(source);
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, source.width, source.height);
    context.drawImage(canvas, 0, 0);
  }
  return canvasToBlob(source, settings.format, settings.quality / 100);
}

/** Names an export after its source, such as `photo.heic` → `photo-edited.jpg`. */
export function createExportName(sourceName: string, suffix: string, format: CanvasImageType) {
  return replaceExtension(addFileNameSuffix(sourceName, suffix), getImageExtension(format));
}
