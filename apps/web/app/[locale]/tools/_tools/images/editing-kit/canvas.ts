import { loadImageBitmap } from "../../../../../../lib/tools/images";
import { fitWithin, limitPixelCount, type Size } from "./geometry";

/** Safari's largest canvas area, which every export stays within. */
const maxCanvasPixels = 16_777_216;

export function createCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

export function getContext2d(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas is unavailable in this browser.");
  return context;
}

/** Decodes an image upright and scales it down to the largest size every browser can draw. */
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

/** The longest side of a preview, sharp on high-density screens without drawing every pixel. */
export function getPreviewMaxSide() {
  const density = typeof window === "undefined" ? 1 : Math.min(2, window.devicePixelRatio || 1);
  return Math.round(1000 * density);
}

/** Draws an image scaled to fit within a longest side. */
export function drawScaled(source: CanvasImageSource & Size, maxSide: number) {
  const size = fitWithin(source, maxSide);
  const canvas = createCanvas(size.width, size.height);
  const context = getContext2d(canvas);
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, size.width, size.height);
  return canvas;
}

/** Draws pixels into a canvas element, resizing it to match. */
export function paintImageData(canvas: HTMLCanvasElement, image: ImageData) {
  if (canvas.width !== image.width) canvas.width = image.width;
  if (canvas.height !== image.height) canvas.height = image.height;
  getContext2d(canvas).putImageData(image, 0, 0);
}
