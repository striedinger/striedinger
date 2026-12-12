import { canvasToBlob, loadImageBitmap } from "../../../../../../lib/tools/images";
import { hasText } from "../../../../../../lib/values";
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
  readonly background: string | null;
  readonly file: File;
  readonly format: BatchOutputFormat;
  readonly limits: CanvasLimits;
  readonly options: ResizeOptions;
  readonly quality: number;
}

export interface ResizeResult {
  readonly blob: Blob;
  readonly height: number;
  readonly width: number;
}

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
    if (hasText(fill)) {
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
