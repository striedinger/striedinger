import type { ReadonlyValue } from "../values";
export function loadImageBitmap(file: Blob) {
  return createImageBitmap(file, { imageOrientation: "from-image" });
}

export type CanvasImageType = "image/png" | "image/jpeg" | "image/webp";

export function canvasToBlob<CanvasType extends HTMLCanvasElement | OffscreenCanvas>(
  canvas: ReadonlyValue<CanvasType>,
  type: CanvasImageType = "image/png",
  quality?: number,
): Promise<Blob> {
  if ("convertToBlob" in canvas) {
    return canvas.convertToBlob(quality === undefined ? { type } : { type, quality });
  }
  return new Promise(function encodeCanvas(resolve, reject) {
    canvas.toBlob(
      function receiveBlob(blob) {
        if (blob) resolve(blob);
        else reject(new Error("The canvas could not be encoded."));
      },
      type,
      quality,
    );
  });
}

export function getImageExtension(type: CanvasImageType) {
  return type === "image/jpeg" ? "jpg" : type.slice("image/".length);
}
