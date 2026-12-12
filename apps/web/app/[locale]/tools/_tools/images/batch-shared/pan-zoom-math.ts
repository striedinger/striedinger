export interface PanZoomState {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

interface Size {
  readonly height: number;
  readonly width: number;
}

interface Point {
  readonly x: number;
  readonly y: number;
}

export function getFitScale(content: Size, viewport: Size, mode: "actual" | "fill" | "fit") {
  if (mode === "actual" || content.width <= 0 || content.height <= 0) return 1;
  const horizontal = viewport.width / content.width;
  const vertical = viewport.height / content.height;
  return mode === "fit" ? Math.min(horizontal, vertical) : Math.max(horizontal, vertical);
}

export function centerContent(content: Size, viewport: Size, scale: number): PanZoomState {
  return {
    scale,
    x: (viewport.width - content.width * scale) / 2,
    y: (viewport.height - content.height * scale) / 2,
  };
}

export function zoomAround(
  state: PanZoomState,
  factor: number,
  point: Point,
  limits: { readonly max: number; readonly min: number },
): PanZoomState {
  const scale = Math.min(limits.max, Math.max(limits.min, state.scale * factor));
  const ratio = scale / state.scale;
  return {
    scale,
    x: point.x - (point.x - state.x) * ratio,
    y: point.y - (point.y - state.y) * ratio,
  };
}

function clampAxis(offset: number, contentLength: number, viewportLength: number) {
  if (contentLength <= viewportLength) return (viewportLength - contentLength) / 2;
  return Math.min(0, Math.max(viewportLength - contentLength, offset));
}

export function clampPan(state: PanZoomState, content: Size, viewport: Size): PanZoomState {
  return {
    scale: state.scale,
    x: clampAxis(state.x, content.width * state.scale, viewport.width),
    y: clampAxis(state.y, content.height * state.scale, viewport.height),
  };
}
