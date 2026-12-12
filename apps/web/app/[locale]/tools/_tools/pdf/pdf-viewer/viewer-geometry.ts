export interface ViewerPageBox {
  readonly rotate: number;
  readonly view: readonly [number, number, number, number];
}

export type ZoomMode = "fit-width" | "fit-page" | number;

export interface PixelRectangle {
  readonly height: number;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

export const cssPixelsPerPoint = 96 / 72;

export const zoomPercentages = [25, 50, 75, 100, 125, 150, 200, 300, 400] as const;

const minimumPercent = 10;
const maximumPercent = 800;

function normalizeRotation(rotation: number) {
  return ((rotation % 360) + 360) % 360;
}

export function getPageSize({ rotate, view }: ViewerPageBox) {
  const width = Math.abs(view[2] - view[0]);
  const height = Math.abs(view[3] - view[1]);
  const rotation = normalizeRotation(rotate);
  return rotation === 90 || rotation === 270 ? { height: width, width: height } : { height, width };
}

export function resolveZoomScale(
  mode: ZoomMode,
  referenceSize: { readonly height: number; readonly width: number },
  available: { readonly height: number; readonly width: number },
) {
  if (typeof mode === "number") return (mode / 100) * cssPixelsPerPoint;
  const widthScale = available.width / referenceSize.width;
  const scale =
    mode === "fit-width"
      ? widthScale
      : Math.min(widthScale, available.height / referenceSize.height);
  const percent = (scale / cssPixelsPerPoint) * 100;
  return (Math.min(maximumPercent, Math.max(minimumPercent, percent)) / 100) * cssPixelsPerPoint;
}

export function stepZoomPercent(scale: number, direction: 1 | -1) {
  const percent = Math.round((scale / cssPixelsPerPoint) * 100);
  const presets = direction === 1 ? zoomPercentages : zoomPercentages.toReversed();
  const next = presets.find(function isBeyond(preset) {
    return direction === 1 ? preset > percent : preset < percent;
  });
  return next ?? presets.at(-1) ?? 100;
}

export function layoutPages(
  sizes: ReadonlyArray<{ readonly height: number; readonly width: number }>,
  scale: number,
  gap: number,
) {
  const tops: number[] = [];
  const heights: number[] = [];
  let offset = gap;
  let maximumWidth = 0;
  for (const size of sizes) {
    tops.push(offset);
    const height = Math.round(size.height * scale);
    heights.push(height);
    maximumWidth = Math.max(maximumWidth, Math.round(size.width * scale));
    offset += height + gap;
  }
  return { heights, maximumWidth, tops, totalHeight: offset };
}

export function findPageIndexAt(tops: readonly number[], y: number) {
  let low = 0;
  let high = tops.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if ((tops[middle] ?? 0) <= y) low = middle;
    else high = middle - 1;
  }
  return Math.max(0, low);
}

export function getVisiblePageRange(
  layout: { readonly heights: readonly number[]; readonly tops: readonly number[] },
  start: number,
  end: number,
) {
  if (layout.tops.length === 0) return { first: 0, last: -1 };
  const first = findPageIndexAt(layout.tops, start);
  const firstBottom = (layout.tops[first] ?? 0) + (layout.heights[first] ?? 0);
  const firstVisible = firstBottom < start ? Math.min(first + 1, layout.tops.length - 1) : first;
  return { first: firstVisible, last: Math.max(firstVisible, findPageIndexAt(layout.tops, end)) };
}

export function toPixelRectangle(
  rectangle: readonly [number, number, number, number],
  page: ViewerPageBox,
  scale: number,
): PixelRectangle {
  const [left, bottom, right, top] = page.view;
  const rotation = normalizeRotation(page.rotate);
  function mapPoint(x: number, y: number): [number, number] {
    if (rotation === 90) return [(y - bottom) * scale, (x - left) * scale];
    if (rotation === 180) return [(right - x) * scale, (y - bottom) * scale];
    if (rotation === 270) return [(top - y) * scale, (right - x) * scale];
    return [(x - left) * scale, (top - y) * scale];
  }
  const [x1, y1] = mapPoint(rectangle[0], rectangle[1]);
  const [x2, y2] = mapPoint(rectangle[2], rectangle[3]);
  return {
    height: Math.abs(y2 - y1),
    width: Math.abs(x2 - x1),
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
  };
}
