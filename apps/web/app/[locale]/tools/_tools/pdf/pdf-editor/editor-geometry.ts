import type { ViewRect } from "../pdf-redact/redaction-geometry";
import type { PagePoint } from "./editor-objects";

export type ResizeHandle = "nw" | "ne" | "sw" | "se";

export const resizeHandles: readonly ResizeHandle[] = ["nw", "ne", "sw", "se"];

interface PageBounds {
  readonly height: number;
  readonly width: number;
}

export function rectFromPoints(start: PagePoint, end: PagePoint): ViewRect {
  return {
    height: Math.abs(end[1] - start[1]),
    left: Math.min(start[0], end[0]),
    top: Math.min(start[1], end[1]),
    width: Math.abs(end[0] - start[0]),
  };
}

export function moveRect(rect: ViewRect, deltaX: number, deltaY: number, page: PageBounds) {
  return {
    ...rect,
    left: Math.min(Math.max(rect.left + deltaX, 0), Math.max(0, page.width - rect.width)),
    top: Math.min(Math.max(rect.top + deltaY, 0), Math.max(0, page.height - rect.height)),
  };
}

export function resizeRect(
  rect: ViewRect,
  handle: ResizeHandle,
  deltaX: number,
  deltaY: number,
  minimum: number,
  keepAspect: boolean,
): ViewRect {
  const growsLeft = handle === "nw" || handle === "sw";
  const growsUp = handle === "nw" || handle === "ne";
  let width = Math.max(minimum, rect.width + (growsLeft ? -deltaX : deltaX));
  let height = Math.max(minimum, rect.height + (growsUp ? -deltaY : deltaY));
  if (keepAspect && rect.width > 0 && rect.height > 0) {
    const scale = Math.max(width / rect.width, height / rect.height);
    const smallest = Math.max(minimum / rect.width, minimum / rect.height);
    width = rect.width * Math.max(scale, smallest);
    height = rect.height * Math.max(scale, smallest);
  }
  return {
    height,
    left: growsLeft ? rect.left + rect.width - width : rect.left,
    top: growsUp ? rect.top + rect.height - height : rect.top,
    width,
  };
}

export function smoothStroke(points: readonly PagePoint[], radius = 2): PagePoint[] {
  if (points.length < 3) return [...points];
  return points.map(function averagePoint(point, index) {
    if (index === 0 || index === points.length - 1) return point;
    const reach = Math.min(radius, index, points.length - 1 - index);
    let sumX = 0;
    let sumY = 0;
    for (let offset = -reach; offset <= reach; offset += 1) {
      const neighbor = points[index + offset] ?? point;
      sumX += neighbor[0];
      sumY += neighbor[1];
    }
    const count = reach * 2 + 1;
    return [sumX / count, sumY / count] as const;
  });
}

export function normalizeStroke(points: readonly PagePoint[], lineWidth: number) {
  const xs = points.map(function readX(point) {
    return point[0];
  });
  const ys = points.map(function readY(point) {
    return point[1];
  });
  const padding = lineWidth / 2;
  const left = Math.min(...xs) - padding;
  const top = Math.min(...ys) - padding;
  const width = Math.max(Math.max(...xs) + padding - left, 1);
  const height = Math.max(Math.max(...ys) + padding - top, 1);
  return {
    points: points.map(function relativePoint(point): PagePoint {
      return [(point[0] - left) / width, (point[1] - top) / height];
    }),
    rect: { height, left, top, width },
  };
}

export function placePoints(points: readonly PagePoint[], rect: ViewRect) {
  return points.map(function absolutePoint(point): PagePoint {
    return [rect.left + point[0] * rect.width, rect.top + point[1] * rect.height];
  });
}

export function getStrokePath(points: readonly PagePoint[]) {
  const [first, ...rest] = points;
  if (!first) return "";
  if (rest.length === 0) return `M ${first[0]} ${first[1]} L ${first[0]} ${first[1]}`;
  let path = `M ${first[0]} ${first[1]}`;
  for (const [index, point] of rest.entries()) {
    const next = rest[index + 1];
    if (!next) {
      path += ` L ${point[0]} ${point[1]}`;
      continue;
    }
    path += ` Q ${point[0]} ${point[1]} ${(point[0] + next[0]) / 2} ${(point[1] + next[1]) / 2}`;
  }
  return path;
}

export function getArrowHead(from: PagePoint, to: PagePoint, lineWidth: number) {
  const length = Math.max(8, lineWidth * 4);
  const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
  const spread = Math.PI / 7;
  function corner(direction: number): PagePoint {
    return [
      to[0] - length * Math.cos(angle + direction * spread),
      to[1] - length * Math.sin(angle + direction * spread),
    ];
  }
  return [corner(1), corner(-1)] as const;
}

export function getLineEnds(start: PagePoint, end: PagePoint) {
  const from: PagePoint = [start[0] <= end[0] ? 0 : 1, start[1] <= end[1] ? 0 : 1];
  const to: PagePoint = [1 - from[0], 1 - from[1]];
  return { from, to };
}
