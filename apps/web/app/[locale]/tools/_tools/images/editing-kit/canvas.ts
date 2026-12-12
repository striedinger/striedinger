import type { ReadonlyValue } from "../../../../../../lib/values";

import { loadImageBitmap } from "../../../../../../lib/tools/images";
import { fitWithin, limitPixelCount, type Size } from "./geometry";

const maxCanvasPixels = 16_777_216;

export function createCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

export function getContext2d<CanvasType extends HTMLCanvasElement>(canvas: Readonly<CanvasType>) {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas is unavailable in this browser.");
  return context;
}

export async function loadSourceImage(file: Blob) {
  const bitmap = await loadImageBitmap(file);
  const limited = limitPixelCount(bitmap, maxCanvasPixels);
  if (limited.width === bitmap.width && limited.height === bitmap.height) return bitmap;
  const resized = await createImageBitmap(bitmap, {
    resizeWidth: limited.width,
    resizeHeight: limited.height,
    resizeQuality: "high",
  });
  bitmap.close();
  return resized;
}

export function getPreviewMaxSide() {
  const density = typeof window === "undefined" ? 1 : Math.min(2, window.devicePixelRatio || 1);
  return Math.round(1000 * density);
}

export function drawScaled<SourceType extends CanvasImageSource & Size>(
  source: ReadonlyValue<SourceType>,
  maxSide: number,
) {
  const size = fitWithin(source, maxSide);
  const canvas = createCanvas(size.width, size.height);
  const context = getContext2d(canvas);
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, size.width, size.height);
  return canvas;
}

export function paintImageData<ImageType extends ImageData, Canvas extends HTMLCanvasElement>(
  canvas: Canvas,
  image: Readonly<ImageType>,
): Canvas {
  if (canvas.width !== image.width) canvas.width = image.width;
  if (canvas.height !== image.height) canvas.height = image.height;
  getContext2d(canvas).putImageData(image, 0, 0);

  return canvas;
}
