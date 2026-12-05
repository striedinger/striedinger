import { canvasToBlob, loadImageBitmap } from "../../../../../../lib/tools/images";
import { getCanvasLimitScale, type CanvasLimits } from "../batch-shared/canvas-limits";
import {
  createDrawingCanvas,
  getDrawingContext,
  type DrawingCanvas,
} from "../batch-shared/drawing-canvas";
import {
  resolveOutputType,
  supportsTransparency,
  type BatchOutputFormat,
} from "../batch-shared/output-format";
import { planTransform, type TransformOptions } from "./transform-geometry";

/**
 * Draws an image rotated, flipped, cropped or padded, and framed. Flips mirror the result as
 * it is seen, after rotation. `fill` paints the padding and frame; `null` leaves them clear.
 */
export function renderTransform(
  image: ImageBitmap,
  options: TransformOptions,
  fill: string | null,
  scale = 1,
): DrawingCanvas {
  const plan = planTransform(image.width, image.height, options, scale);
  const oriented = createDrawingCanvas(plan.oriented.width, plan.oriented.height);
  const orientedContext = getDrawingContext(oriented);
  orientedContext.translate(plan.oriented.width / 2, plan.oriented.height / 2);
  orientedContext.scale(options.flipHorizontal ? -1 : 1, options.flipVertical ? -1 : 1);
  orientedContext.rotate((options.rotation * Math.PI) / 180);
  orientedContext.drawImage(image, -image.width / 2, -image.height / 2);

  const output = createDrawingCanvas(plan.width, plan.height);
  const context = getDrawingContext(output);
  if (fill) {
    context.fillStyle = fill;
    context.fillRect(0, 0, plan.width, plan.height);
  }
  context.drawImage(
    oriented,
    plan.source.x,
    plan.source.y,
    plan.source.width,
    plan.source.height,
    plan.target.x,
    plan.target.y,
    plan.target.width,
    plan.target.height,
  );
  return output;
}

export interface TransformRequest {
  file: File;
  /** The frame and padding color; `null` keeps them transparent where the format allows. */
  fill: string | null;
  format: BatchOutputFormat;
  /** The largest canvas the page's browser can draw, which a worker cannot detect itself. */
  limits: CanvasLimits;
  options: TransformOptions;
  quality: number;
}

export interface TransformResult {
  blob: Blob;
  height: number;
  width: number;
}

/** Decodes, transforms, and re-encodes one image file. */
export async function transformImage(request: TransformRequest): Promise<TransformResult> {
  const bitmap = await loadImageBitmap(request.file);
  try {
    const plan = planTransform(bitmap.width, bitmap.height, request.options);
    const fitsCanvas =
      getCanvasLimitScale(plan.oriented.width, plan.oriented.height, request.limits) >= 1 &&
      getCanvasLimitScale(plan.width, plan.height, request.limits) >= 1;
    if (!fitsCanvas) throw new Error("too-large");
    const type = resolveOutputType(request.format, request.file.type);
    const fill = request.fill ?? (supportsTransparency(type) ? null : "#ffffff");
    const canvas = renderTransform(bitmap, request.options, fill);
    const blob = await canvasToBlob(canvas, type, request.quality / 100);
    return { blob, height: canvas.height, width: canvas.width };
  } finally {
    bitmap.close();
  }
}
