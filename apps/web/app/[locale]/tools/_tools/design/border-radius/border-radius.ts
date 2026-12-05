import { roundTo } from "../shared/color";

export const cornerNames = ["topLeft", "topRight", "bottomRight", "bottomLeft"] as const;
export type CornerName = (typeof cornerNames)[number];

/** A corner's horizontal and vertical radius. */
interface CornerRadius {
  x: number;
  y: number;
}

export type CornerRadii = Readonly<Record<CornerName, CornerRadius>>;

export type RadiusUnit = "px" | "%";

function formatValue(value: number, unit: RadiusUnit) {
  const rounded = roundTo(value, 1);
  return rounded === 0 ? "0" : `${String(rounded)}${unit}`;
}

/** Shortens four corner values the way the CSS shorthand allows. */
export function compressCorners(values: readonly [string, string, string, string]) {
  const [topLeft, topRight, bottomRight, bottomLeft] = values;
  if (topRight === bottomLeft) {
    if (topLeft === bottomRight) return topLeft === topRight ? topLeft : `${topLeft} ${topRight}`;
    return `${topLeft} ${topRight} ${bottomRight}`;
  }
  return values.join(" ");
}

/** The shortest `border-radius` value, with the `/` form only when a corner is elliptical. */
export function formatBorderRadius(radii: CornerRadii, unit: RadiusUnit) {
  function list(axis: "x" | "y") {
    return compressCorners([
      formatValue(radii.topLeft[axis], unit),
      formatValue(radii.topRight[axis], unit),
      formatValue(radii.bottomRight[axis], unit),
      formatValue(radii.bottomLeft[axis], unit),
    ]);
  }
  const horizontal = list("x");
  const vertical = list("y");
  return horizontal === vertical ? horizontal : `${horizontal} / ${vertical}`;
}

/** Every corner at the same circular radius. */
export function uniformRadii(value: number): CornerRadii {
  return {
    topLeft: { x: value, y: value },
    topRight: { x: value, y: value },
    bottomRight: { x: value, y: value },
    bottomLeft: { x: value, y: value },
  };
}

/**
 * An organic blob as eight percentages, where opposite edges' radii add up to 100% so the
 * shape stays closed. `complexity` from 0 (a circle) to 1 (strongly irregular).
 */
export function createBlobRadii(random: () => number, complexity: number): CornerRadii {
  const spread = 45 * Math.min(1, Math.max(0, complexity));
  function sample() {
    return roundTo(50 + (random() * 2 - 1) * spread, 0);
  }
  const top = sample();
  const bottom = sample();
  const left = sample();
  const right = sample();
  return {
    topLeft: { x: top, y: left },
    topRight: { x: 100 - top, y: right },
    bottomRight: { x: bottom, y: 100 - right },
    bottomLeft: { x: 100 - bottom, y: 100 - left },
  };
}

export interface Point {
  x: number;
  y: number;
}

/**
 * Points around a circle at even angles whose distance from the center varies at random by up
 * to `randomness` (0–1) of the radius.
 */
export function createBlobPoints(
  count: number,
  randomness: number,
  random: () => number,
  size = 200,
): Point[] {
  const center = size / 2;
  const radius = size * 0.45;
  return Array.from({ length: Math.max(3, Math.round(count)) }, function createPoint(_, index) {
    const angle = (index / Math.max(3, Math.round(count))) * Math.PI * 2;
    const distance = radius * (1 - randomness * random() * 0.6);
    return {
      x: roundTo(center + Math.cos(angle) * distance, 2),
      y: roundTo(center + Math.sin(angle) * distance, 2),
    };
  });
}

/** A smooth closed path through every point, from Catmull-Rom splines as cubic Béziers. */
export function createSmoothClosedPath(points: readonly Point[]) {
  const count = points.length;
  if (count < 3) return "";
  function at(index: number): Point {
    return points[((index % count) + count) % count] ?? { x: 0, y: 0 };
  }
  function format(point: Point) {
    return `${String(roundTo(point.x, 2))} ${String(roundTo(point.y, 2))}`;
  }
  const segments = points.map(function createSegment(point, index) {
    const previous = at(index - 1);
    const next = at(index + 1);
    const afterNext = at(index + 2);
    const control1 = {
      x: point.x + (next.x - previous.x) / 6,
      y: point.y + (next.y - previous.y) / 6,
    };
    const control2 = {
      x: next.x - (afterNext.x - point.x) / 6,
      y: next.y - (afterNext.y - point.y) / 6,
    };
    return `C ${format(control1)}, ${format(control2)}, ${format(next)}`;
  });
  return `M ${format(at(0))} ${segments.join(" ")} Z`;
}

export function formatBlobSvg(path: string, fill: string, size = 200) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${String(size)} ${String(size)}" width="${String(size)}" height="${String(size)}">\n  <path d="${path}" fill="${fill}"/>\n</svg>`;
}
