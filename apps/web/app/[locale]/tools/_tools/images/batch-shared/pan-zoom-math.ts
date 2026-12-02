/** A content layer drawn at `scale`, its top-left corner offset by `x` and `y` within the viewport. */
export interface PanZoomState {
  scale: number;
  x: number;
  y: number;
}

interface Size {
  height: number;
  width: number;
}

interface Point {
  x: number;
  y: number;
}

/** The scale that shows all of the content (`fit`), fills the viewport (`fill`), or shows pixels 1:1 (`actual`). */
export function getFitScale(content: Size, viewport: Size, mode: "actual" | "fill" | "fit") {
  if (mode === "actual" || content.width <= 0 || content.height <= 0) return 1;
  const horizontal = viewport.width / content.width;
  const vertical = viewport.height / content.height;
  return mode === "fit" ? Math.min(horizontal, vertical) : Math.max(horizontal, vertical);
}

/** Centers content of the given size in the viewport at a scale. */
export function centerContent(content: Size, viewport: Size, scale: number): PanZoomState {
  return {
    scale,
    x: (viewport.width - content.width * scale) / 2,
    y: (viewport.height - content.height * scale) / 2,
  };
}

/** Zooms by a factor while the content under `point` stays under it. */
export function zoomAround(
  state: PanZoomState,
  factor: number,
  point: Point,
  limits: { max: number; min: number },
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

/** Keeps content that is larger than the viewport covering it, and centers content that is smaller. */
export function clampPan(state: PanZoomState, content: Size, viewport: Size): PanZoomState {
  return {
    scale: state.scale,
    x: clampAxis(state.x, content.width * state.scale, viewport.width),
    y: clampAxis(state.y, content.height * state.scale, viewport.height),
  };
}
