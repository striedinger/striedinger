import { canvasToBlob, loadImageBitmap } from "../../../../../../lib/tools/images";
import { getCanvasLimitScale, type CanvasLimits } from "../batch-shared/canvas-limits";
import {
  createDrawingCanvas,
  drawImageHighQuality,
  getDrawingContext,
} from "../batch-shared/drawing-canvas";
import {
  resolveOutputType,
  supportsTransparency,
  type BatchOutputFormat,
} from "../batch-shared/output-format";
import { planResize, type ResizeOptions } from "./resize-geometry";

export interface ResizeRequest {
  /** A color for the padding around contained images; `null` keeps it transparent. */
  background: string | null;
  file: File;
  format: BatchOutputFormat;
  limits: CanvasLimits;
  options: ResizeOptions;
  /** From 1 to 100. */
  quality: number;
}

export interface ResizeResult {
  blob: Blob;
  height: number;
  width: number;
}

/** Decodes, resizes, and re-encodes one image file. */
export async function resizeImage(request: ResizeRequest): Promise<ResizeResult> {
  const bitmap = await loadImageBitmap(request.file);
  try {
    const plan = planResize(bitmap.width, bitmap.height, request.options);
    if (getCanvasLimitScale(plan.width, plan.height, request.limits) < 1) {
      throw new Error("too-large");
    }
    const type = resolveOutputType(request.format, request.file.type);
    const canvas = createDrawingCanvas(plan.width, plan.height);
    const context = getDrawingContext(canvas);
    const fill = request.background ?? (supportsTransparency(type) ? null : "#ffffff");
    if (fill) {
      context.fillStyle = fill;
      context.fillRect(0, 0, plan.width, plan.height);
    }
    drawImageHighQuality(context, bitmap, plan.source, plan.target);
    const blob = await canvasToBlob(canvas, type, request.quality / 100);
    return { blob, height: plan.height, width: plan.width };
  } finally {
    bitmap.close();
  }
}
