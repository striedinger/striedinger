import type { ReadonlyValue } from "../../../../../../lib/values";
export type DrawingCanvas = OffscreenCanvas | HTMLCanvasElement;
export type DrawingContext = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

export function createDrawingCanvas(width: number, height: number): DrawingCanvas {
  const safeWidth = Math.max(1, Math.round(width));
  const safeHeight = Math.max(1, Math.round(height));
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(safeWidth, safeHeight);
  const canvas = document.createElement("canvas");
  canvas.width = safeWidth;
  canvas.height = safeHeight;
  return canvas;
}

export function getDrawingContext<CanvasType extends DrawingCanvas>(
  canvas: ReadonlyValue<CanvasType>,
  options?: Readonly<CanvasRenderingContext2DSettings>,
): DrawingContext {
  const context =
    canvas instanceof HTMLCanvasElement
      ? canvas.getContext("2d", options)
      : canvas.getContext("2d", options);
  if (!context) throw new Error("A 2D canvas is not available.");
  return context;
}
