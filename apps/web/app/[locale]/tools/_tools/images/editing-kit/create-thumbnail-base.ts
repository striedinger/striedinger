import { createCanvas, getContext2d } from "./canvas";

/** A small square, center-cropped copy of an image for effect thumbnails. */
export function createThumbnailBase(source: HTMLCanvasElement, side = 160) {
  const canvas = createCanvas(side, side);
  const context = getContext2d(canvas);
  const crop = Math.min(source.width, source.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(
    source,
    (source.width - crop) / 2,
    (source.height - crop) / 2,
    crop,
    crop,
    0,
    0,
    side,
    side,
  );
  return context.getImageData(0, 0, side, side);
}
