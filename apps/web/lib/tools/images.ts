export function loadImageBitmap(file: Blob) {
  return createImageBitmap(file, { imageOrientation: "from-image" });
}

export type CanvasImageType = "image/png" | "image/jpeg" | "image/webp";

export function canvasToBlob(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  type: CanvasImageType = "image/png",
  quality?: number,
): Promise<Blob> {
  if (canvas instanceof OffscreenCanvas) {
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
