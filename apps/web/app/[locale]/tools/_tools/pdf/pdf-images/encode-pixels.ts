import { canvasToBlob } from "../../../../../../lib/tools/images";

export function createImageCanvas(width: number, height: number) {
  return typeof OffscreenCanvas === "function"
    ? new OffscreenCanvas(width, height)
    : Object.assign(document.createElement("canvas"), { height, width });
}

export async function encodePixelsAsPng(pixels: Uint8ClampedArray, width: number, height: number) {
  const canvas = createImageCanvas(width, height);
  const context = canvas.getContext("2d") as CanvasRenderingContext2D | null;
  if (!context) throw new Error("Canvas is unavailable in this browser.");
  context.putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0);
  try {
    return await canvasToBlob(canvas, "image/png");
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
