import type { ReadonlyValue } from "../../../../../../lib/values";
export interface Placement {
  readonly height: number;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

export function placeImage(
  imageWidth: number,
  imageHeight: number,
  frameWidth: number,
  frameHeight: number,
  fit: "cover" | "contain",
  focusX = 0.5,
  focusY = 0.5,
  zoom = 1,
): Placement {
  const fitScale =
    fit === "cover"
      ? Math.max(frameWidth / imageWidth, frameHeight / imageHeight)
      : Math.min(frameWidth / imageWidth, frameHeight / imageHeight);
  const scale = fitScale * Math.max(1, zoom);
  const width = imageWidth * scale;
  const height = imageHeight * scale;
  return {
    width,
    height,
    x: (frameWidth - width) * clamp01(focusX),
    y: (frameHeight - height) * clamp01(focusY),
  };
}

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value));
}

export function drawBlurredImage<
  ImageType extends CanvasImageSource,
  Context extends CanvasRenderingContext2D,
>(context: Context, image: ReadonlyValue<ImageType>, placement: Placement, blur: number): Context {
  if (blur <= 0) {
    context.drawImage(image, placement.x, placement.y, placement.width, placement.height);
    return context;
  }
  const factor = Math.max(1, blur / 2);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(placement.width / factor));
  canvas.height = Math.max(1, Math.round(placement.height / factor));
  const small = canvas.getContext("2d");
  if (!small) return context;
  small.imageSmoothingQuality = "high";
  small.drawImage(image, 0, 0, canvas.width, canvas.height);
  context.save();
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(canvas, placement.x, placement.y, placement.width, placement.height);
  context.restore();

  return context;
}
