import type { ReadonlyValue } from "../../../../../../lib/values";
import type { PdfImageAsset } from "../documents-shared/read-image-for-pdf";
import type { PagePoint } from "./editor-objects";

import { canvasToBlob } from "../../../../../../lib/tools/images";
import { getStrokePath } from "./editor-geometry";

export const signatureFontFamily =
  '"Snell Roundhand", "Segoe Script", "Brush Script MT", "Apple Chancery", "Lucida Handwriting", cursive';

async function toAsset<CanvasType extends HTMLCanvasElement>(
  canvas: ReadonlyValue<CanvasType>,
): Promise<PdfImageAsset> {
  const blob = await canvasToBlob(canvas, "image/png");
  return {
    bytes: new Uint8Array(await blob.arrayBuffer()),
    height: canvas.height,
    type: "image/png",
    url: canvas.toDataURL("image/png"),
    width: canvas.width,
  };
}

export function strokesToImage(
  strokes: readonly (readonly PagePoint[])[],
  lineWidth: number,
  color: string,
) {
  const points = strokes.flat();
  const padding = lineWidth * 2;
  const xs = points.map(function readX(point) {
    return point[0];
  });
  const ys = points.map(function readY(point) {
    return point[1];
  });
  const left = Math.min(...xs) - padding;
  const top = Math.min(...ys) - padding;
  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil((Math.max(...xs) + padding - left) * scale));
  canvas.height = Math.max(1, Math.ceil((Math.max(...ys) + padding - top) * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable in this browser.");
  context.scale(scale, scale);
  context.translate(-left, -top);
  context.strokeStyle = color;
  context.lineWidth = lineWidth;
  context.lineCap = "round";
  context.lineJoin = "round";
  for (const stroke of strokes) context.stroke(new Path2D(getStrokePath(stroke)));
  return toAsset(canvas);
}

export function typedSignatureToImage(name: string, color: string) {
  const fontSize = 120;
  const font = `${fontSize}px ${signatureFontFamily}`;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable in this browser.");
  context.font = font;
  const metrics = context.measureText(name);
  canvas.width = Math.max(1, Math.ceil(metrics.width + fontSize * 0.6));
  canvas.height = Math.ceil(fontSize * 1.6);
  context.font = font;
  context.fillStyle = color;
  context.textBaseline = "alphabetic";
  context.fillText(name, fontSize * 0.3, fontSize * 1.15);
  return toAsset(canvas);
}
