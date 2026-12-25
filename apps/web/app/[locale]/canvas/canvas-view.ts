import { boardSize } from "./shared-stroke";

const edgeMargin = 96;
const maximumScale = 5;

export interface ViewSize {
  readonly height: number;
  readonly width: number;
}

export interface CanvasView {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

export interface ViewAnchor {
  readonly x: number;
  readonly y: number;
}

function clampOffset(offset: number, viewLength: number, contentLength: number) {
  if (contentLength + edgeMargin * 2 <= viewLength) return (viewLength - contentLength) / 2;
  return Math.min(edgeMargin, Math.max(viewLength - contentLength - edgeMargin, offset));
}

export function clampView(view: CanvasView, size: ViewSize): CanvasView {
  const minimumScale =
    Math.min(size.width / boardSize.w, size.height / boardSize.h, maximumScale) * 0.9;
  const scale = Math.min(maximumScale, Math.max(minimumScale, view.scale));
  return {
    scale,
    x: clampOffset(view.x, size.width, boardSize.w * scale),
    y: clampOffset(view.y, size.height, boardSize.h * scale),
  };
}

export function createCoveringView({ height, width }: ViewSize): CanvasView {
  const scale = Math.max(width / boardSize.w, height / boardSize.h);
  return {
    scale,
    x: (width - boardSize.w * scale) / 2,
    y: (height - boardSize.h * scale) / 2,
  };
}

export function moveView(
  view: CanvasView,
  from: ViewAnchor,
  to: ViewAnchor,
  zoom: number,
  size: ViewSize,
): CanvasView {
  const { scale } = clampView({ ...view, scale: view.scale * zoom }, size);
  const ratio = scale / view.scale;
  return clampView(
    { scale, x: to.x - (from.x - view.x) * ratio, y: to.y - (from.y - view.y) * ratio },
    size,
  );
}
