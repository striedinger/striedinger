import type { Size } from "../editing-kit/geometry";
import type { Annotations, PhotoGeometry, PhotoLook, Stroke } from "./photo-edit-state";

import { createCanvas, getContext2d } from "../editing-kit/canvas";
import { getStraightenZoom } from "../editing-kit/geometry";
import { pixelStepsClient } from "../editing-kit/pixel-steps-client";
import { drawTextLayer } from "../editing-kit/text-layers";
import { buildLookSteps, getCropRect, getFrameSize } from "./photo-edit-state";

/**
 * Draws a photo turned, mirrored, straightened, and cropped. `scale` is the output's size
 * relative to full resolution; `image` may be a smaller copy of the full-resolution `source`.
 */
export function renderGeometry(
  image: CanvasImageSource,
  source: Size,
  geometry: PhotoGeometry,
  scale: number,
) {
  const frame = getFrameSize(source, geometry);
  const crop = getCropRect(source, geometry);
  const canvas = createCanvas(crop.width * scale, crop.height * scale);
  const context = getContext2d(canvas);
  context.imageSmoothingQuality = "high";
  context.scale(canvas.width / crop.width, canvas.height / crop.height);
  context.translate(-crop.x, -crop.y);
  context.translate(frame.width / 2, frame.height / 2);
  context.rotate((geometry.straighten * Math.PI) / 180);
  const zoom = getStraightenZoom(frame, geometry.straighten);
  context.scale(zoom * (geometry.flipX ? -1 : 1), zoom * (geometry.flipY ? -1 : 1));
  context.rotate((geometry.quarterTurns * Math.PI) / 2);
  context.drawImage(image, -source.width / 2, -source.height / 2, source.width, source.height);
  return canvas;
}

/** Draws a freehand line through its points, smoothed with curves between midpoints. */
export function drawStroke(context: CanvasRenderingContext2D, stroke: Stroke, size: Size) {
  const [first, ...rest] = stroke.points;
  if (!first) return;
  context.save();
  context.strokeStyle = stroke.color;
  context.fillStyle = stroke.color;
  context.lineWidth = (stroke.width / 100) * size.width;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.beginPath();
  context.moveTo(first.x * size.width, first.y * size.height);
  if (rest.length === 0) {
    context.arc(first.x * size.width, first.y * size.height, context.lineWidth / 2, 0, Math.PI * 2);
    context.fill();
    context.restore();
    return;
  }
  let previous = first;
  for (const point of rest) {
    const middleX = ((previous.x + point.x) / 2) * size.width;
    const middleY = ((previous.y + point.y) / 2) * size.height;
    context.quadraticCurveTo(previous.x * size.width, previous.y * size.height, middleX, middleY);
    previous = point;
  }
  context.lineTo(previous.x * size.width, previous.y * size.height);
  context.stroke();
  context.restore();
}

export function drawAnnotations(
  context: CanvasRenderingContext2D,
  annotations: Annotations,
  size: Size,
) {
  for (const stroke of annotations.strokes) drawStroke(context, stroke, size);
  for (const text of annotations.texts) drawTextLayer(context, text, size);
}

/** Renders the finished photo at full resolution, with its look applied off the main thread. */
export async function renderPhotoExport(
  bitmap: ImageBitmap,
  geometry: PhotoGeometry,
  look: PhotoLook,
  annotations: Annotations,
) {
  const canvas = renderGeometry(bitmap, bitmap, geometry, 1);
  const context = getContext2d(canvas);
  const steps = buildLookSteps(look);
  if (steps.length > 0) {
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    context.putImageData(await pixelStepsClient.process(pixels, { steps, scale: 1 }), 0, 0);
  }
  drawAnnotations(context, annotations, canvas);
  return canvas;
}
