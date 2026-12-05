import { canvasToBlob } from "../../../../../../lib/tools/images";
import {
  createCanvasStops,
  getLinearGradientLine,
  getRadialGradientRadii,
  type Gradient,
} from "./gradient";

/** Paints the gradient on a canvas of the given size and encodes it as PNG. */
export async function renderGradientPng(gradient: Gradient, width: number, height: number) {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable.");
  const centerX = (gradient.centerX / 100) * width;
  const centerY = (gradient.centerY / 100) * height;
  let fill: CanvasGradient;
  if (gradient.type === "linear") {
    const line = getLinearGradientLine(gradient.angle, width, height);
    fill = context.createLinearGradient(line.x0, line.y0, line.x1, line.y1);
  } else if (gradient.type === "radial") {
    const { radiusX, radiusY } = getRadialGradientRadii(gradient, width, height);
    const radius = Math.max(radiusX, 1e-3);
    context.translate(centerX, centerY);
    context.scale(1, Math.max(radiusY, 1e-3) / radius);
    context.translate(-centerX, -centerY);
    fill = context.createRadialGradient(centerX, centerY, 0, centerX, centerY, radius);
  } else {
    fill = context.createConicGradient(((gradient.angle - 90) * Math.PI) / 180, centerX, centerY);
  }
  for (const stop of createCanvasStops(gradient)) fill.addColorStop(stop.offset, stop.color);
  context.fillStyle = fill;
  context.fillRect(-width * 4, -height * 4, width * 9, height * 9);
  return canvasToBlob(canvas);
}
