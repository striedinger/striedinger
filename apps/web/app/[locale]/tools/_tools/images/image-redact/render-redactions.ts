import type { Size } from "../editing-kit/geometry";
import type { RedactRegion, RedactShape } from "./redact-regions";

import { createCanvas, getContext2d } from "../editing-kit/canvas";
import { pixelStepsClient } from "../editing-kit/pixel-steps-client";
import { getProcessingArea, getRedactStep } from "./redact-regions";

function traceShape(
  context: CanvasRenderingContext2D,
  shape: RedactShape,
  scale: number,
  offset: { x: number; y: number },
) {
  context.beginPath();
  if (shape.kind === "rect") {
    context.rect(
      shape.rect.x * scale - offset.x,
      shape.rect.y * scale - offset.y,
      shape.rect.width * scale,
      shape.rect.height * scale,
    );
    context.fill();
    return;
  }
  context.lineWidth = shape.size * scale;
  context.lineCap = "round";
  context.lineJoin = "round";
  for (const [index, point] of shape.points.entries()) {
    const x = point.x * scale - offset.x;
    const y = point.y * scale - offset.y;
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  if (shape.points.length === 1) {
    const [point] = shape.points;
    if (point) context.lineTo(point.x * scale - offset.x + 0.01, point.y * scale - offset.y);
  }
  context.stroke();
}

/**
 * Burns redactions into a canvas, region by region. `scale` is the canvas's size relative to
 * the full-resolution image; the result keeps no trace of the covered pixels.
 */
export async function burnRedactions(
  canvas: HTMLCanvasElement,
  regions: readonly RedactRegion[],
  image: Size,
  scale: number,
) {
  const context = getContext2d(canvas);
  for (const region of regions) {
    const step = getRedactStep(region.settings, image);
    if (!step) {
      context.save();
      context.fillStyle = region.settings.fillColor;
      context.strokeStyle = region.settings.fillColor;
      traceShape(context, region.shape, scale, { x: 0, y: 0 });
      context.restore();
      continue;
    }
    const area = getProcessingArea(region, image, scale, canvas);
    if (area.width < 1 || area.height < 1) continue;
    const pixels = context.getImageData(area.x, area.y, area.width, area.height);
    // oxlint-disable-next-line no-await-in-loop -- Overlapping regions build on the previous result.
    const obscured = await pixelStepsClient.process(pixels, { steps: [step], scale });
    const layer = createCanvas(area.width, area.height);
    const layerContext = getContext2d(layer);
    layerContext.putImageData(obscured, 0, 0);
    layerContext.globalCompositeOperation = "destination-in";
    layerContext.fillStyle = "#000000";
    layerContext.strokeStyle = "#000000";
    traceShape(layerContext, region.shape, scale, area);
    context.drawImage(layer, area.x, area.y);
  }
}
