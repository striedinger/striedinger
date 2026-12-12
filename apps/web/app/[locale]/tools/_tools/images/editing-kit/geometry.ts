export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Size {
  readonly height: number;
  readonly width: number;
}

export interface Rect extends Point, Size {}

export function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

export function fitWithin(size: Size, maxWidth: number, maxHeight = maxWidth): Size {
  const scale = Math.min(1, maxWidth / size.width, maxHeight / size.height);
  return {
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale)),
  };
}

export function limitPixelCount(size: Size, maxPixels: number): Size {
  const pixels = size.width * size.height;
  if (pixels <= maxPixels) return size;
  const scale = Math.sqrt(maxPixels / pixels);
  return {
    width: Math.max(1, Math.floor(size.width * scale)),
    height: Math.max(1, Math.floor(size.height * scale)),
  };
}

export function rectFromPoints(start: Point, end: Point): Rect {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
  };
}

export function intersectWithBounds(rect: Rect, bounds: Size): Rect {
  const left = clamp(rect.x, 0, bounds.width);
  const top = clamp(rect.y, 0, bounds.height);
  const right = clamp(rect.x + rect.width, 0, bounds.width);
  const bottom = clamp(rect.y + rect.height, 0, bounds.height);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function moveRectWithin(rect: Rect, delta: Point, bounds: Size): Rect {
  return {
    ...rect,
    x: clamp(rect.x + delta.x, 0, Math.max(0, bounds.width - rect.width)),
    y: clamp(rect.y + delta.y, 0, Math.max(0, bounds.height - rect.height)),
  };
}

export function largestRectWithAspect(bounds: Size, aspect: number): Rect {
  const width = Math.min(bounds.width, bounds.height * aspect);
  const height = width / aspect;
  return { x: (bounds.width - width) / 2, y: (bounds.height - height) / 2, width, height };
}

export const resizeHandles = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;

export type ResizeHandle = (typeof resizeHandles)[number];

export function resizeRect(
  rect: Rect,
  handle: ResizeHandle,
  delta: Point,
  bounds: Size,
  aspect: number | null,
  minSize = 1,
): Rect {
  const movesLeft = handle.includes("w");
  const movesRight = handle.includes("e");
  const movesTop = handle.includes("n");
  const movesBottom = handle.includes("s");
  let left = rect.x;
  let top = rect.y;
  let right = rect.x + rect.width;
  let bottom = rect.y + rect.height;
  if (movesLeft) left = clamp(left + delta.x, 0, right - minSize);
  if (movesRight) right = clamp(right + delta.x, left + minSize, bounds.width);
  if (movesTop) top = clamp(top + delta.y, 0, bottom - minSize);
  if (movesBottom) bottom = clamp(bottom + delta.y, top + minSize, bounds.height);
  if (aspect === null) return { x: left, y: top, width: right - left, height: bottom - top };

  let width = right - left;
  let height = bottom - top;
  const isCorner = (movesLeft || movesRight) && (movesTop || movesBottom);
  if (isCorner) {
    if (width / height > aspect) height = width / aspect;
    else width = height * aspect;
  } else if (movesLeft || movesRight) {
    height = width / aspect;
  } else {
    width = height * aspect;
  }

  const anchorX = movesLeft ? rect.x + rect.width : movesRight ? rect.x : rect.x + rect.width / 2;
  const anchorY = movesTop ? rect.y + rect.height : movesBottom ? rect.y : rect.y + rect.height / 2;
  const maxWidth = movesLeft
    ? anchorX
    : movesRight
      ? bounds.width - anchorX
      : 2 * Math.min(anchorX, bounds.width - anchorX);
  const maxHeight = movesTop
    ? anchorY
    : movesBottom
      ? bounds.height - anchorY
      : 2 * Math.min(anchorY, bounds.height - anchorY);
  const fit = Math.min(1, maxWidth / width, maxHeight / height);
  width *= fit;
  height *= fit;

  const x = movesLeft ? anchorX - width : movesRight ? anchorX : anchorX - width / 2;
  const y = movesTop ? anchorY - height : movesBottom ? anchorY : anchorY - height / 2;
  return { x, y, width, height };
}

export function rotateSizeByQuarterTurns(size: Size, quarterTurns: number): Size {
  return quarterTurns % 2 === 0 ? size : { width: size.height, height: size.width };
}

export function getStraightenZoom(size: Size, degrees: number) {
  const radians = (Math.abs(degrees) * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return Math.max(
    (size.width * cos + size.height * sin) / size.width,
    (size.width * sin + size.height * cos) / size.height,
  );
}

export const gridAnchors = [
  "top-left",
  "top",
  "top-right",
  "left",
  "center",
  "right",
  "bottom-left",
  "bottom",
  "bottom-right",
] as const;

export type GridAnchor = (typeof gridAnchors)[number];

export function getAnchoredCenter(
  anchor: GridAnchor,
  container: Size,
  item: Size,
  margin: number,
): Point {
  const column = anchor.endsWith("left") ? 0 : anchor.endsWith("right") ? 2 : 1;
  const row = anchor.startsWith("top") ? 0 : anchor.startsWith("bottom") ? 2 : 1;
  const xPositions = [
    margin + item.width / 2,
    container.width / 2,
    container.width - margin - item.width / 2,
  ];
  const yPositions = [
    margin + item.height / 2,
    container.height / 2,
    container.height - margin - item.height / 2,
  ];
  return { x: xPositions[column] ?? 0, y: yPositions[row] ?? 0 };
}

export function toLocalPoint(client: Point, elementRect: Rect, space: Size): Point {
  return {
    x: ((client.x - elementRect.x) / Math.max(1, elementRect.width)) * space.width,
    y: ((client.y - elementRect.y) / Math.max(1, elementRect.height)) * space.height,
  };
}

export function getRotatedBounds(size: Size, degrees: number): Size {
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  return {
    width: size.width * cos + size.height * sin,
    height: size.width * sin + size.height * cos,
  };
}
