export type DrawingCanvas = OffscreenCanvas | HTMLCanvasElement;
export type DrawingContext = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

/** Creates an offscreen canvas where supported, so drawing also works in workers. */
export function createDrawingCanvas(width: number, height: number): DrawingCanvas {
  const safeWidth = Math.max(1, Math.round(width));
  const safeHeight = Math.max(1, Math.round(height));
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(safeWidth, safeHeight);
  const canvas = document.createElement("canvas");
  canvas.width = safeWidth;
  canvas.height = safeHeight;
  return canvas;
}

/** Gets a canvas's 2D context, failing loudly when the browser has none to give. */
export function getDrawingContext(
  canvas: DrawingCanvas,
  options?: CanvasRenderingContext2DSettings,
): DrawingContext {
  const context =
    canvas instanceof HTMLCanvasElement
      ? canvas.getContext("2d", options)
      : canvas.getContext("2d", options);
  if (!context) throw new Error("A 2D canvas is not available.");
  return context;
}
