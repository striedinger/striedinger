export type DrawingCanvas = HTMLCanvasElement | OffscreenCanvas;
export type DrawingContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export function createDrawingCanvas(width: number, height: number): DrawingCanvas {
  const safeWidth = Math.max(1, Math.round(width));
  const safeHeight = Math.max(1, Math.round(height));
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(safeWidth, safeHeight);
  const canvas = document.createElement("canvas");
  canvas.width = safeWidth;
  canvas.height = safeHeight;
  return canvas;
}

export function getDrawingContext(canvas: DrawingCanvas): DrawingContext {
  const context = canvas.getContext("2d") as DrawingContext | null;
  if (!context) throw new Error("The canvas could not be created.");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  return context;
}

interface Rectangle {
  height: number;
  width: number;
  x: number;
  y: number;
}

export function drawImageHighQuality(
  context: DrawingContext,
  image: CanvasImageSource & { height: number; width: number },
  source: Rectangle,
  target: Rectangle,
) {
  let current: CanvasImageSource = image;
  let currentRect = source;
  while (currentRect.width / 2 >= target.width && currentRect.height / 2 >= target.height) {
    const halfWidth = Math.max(1, Math.round(currentRect.width / 2));
    const halfHeight = Math.max(1, Math.round(currentRect.height / 2));
    const step = createDrawingCanvas(halfWidth, halfHeight);
    getDrawingContext(step).drawImage(
      current,
      currentRect.x,
      currentRect.y,
      currentRect.width,
      currentRect.height,
      0,
      0,
      halfWidth,
      halfHeight,
    );
    current = step;
    currentRect = { x: 0, y: 0, width: halfWidth, height: halfHeight };
  }
  context.drawImage(
    current,
    currentRect.x,
    currentRect.y,
    currentRect.width,
    currentRect.height,
    target.x,
    target.y,
    target.width,
    target.height,
  );
}
