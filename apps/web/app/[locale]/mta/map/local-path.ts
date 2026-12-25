import { decodePolyline } from "../../../../lib/mta/polyline";
import { toLocalPoint, type LocalPoint } from "./local-space";

export interface LocalPath {
  readonly points: readonly LocalPoint[];
  readonly distances: readonly number[];
  readonly length: number;
}

export function createLocalPath(polyline: string): LocalPath {
  const points = decodePolyline(polyline).map(function toLocal(point) {
    return toLocalPoint(point);
  });
  const distances: number[] = [];
  let length = 0;
  for (const [index, point] of points.entries()) {
    const previous = points[index - 1] ?? point;
    length += Math.hypot(point[0] - previous[0], point[1] - previous[1]);
    distances.push(length);
  }
  return { points, distances, length };
}

export function sampleLocalPath(path: LocalPath, distance: number): LocalPoint {
  const { points, distances } = path;
  let index = points.length - 1;
  while (index > 1 && (distances[index - 1] ?? 0) >= distance) index -= 1;
  const end = points[index] ?? [0, 0];
  const start = points[index - 1] ?? end;
  const startDistance = distances[index - 1] ?? 0;
  const length = (distances[index] ?? 0) - startDistance || 1;
  const ratio = Math.min(1, Math.max(0, (distance - startDistance) / length));
  return [start[0] + (end[0] - start[0]) * ratio, start[1] + (end[1] - start[1]) * ratio];
}

export function findNearestOnPath(
  path: LocalPath,
  point: LocalPoint,
): { readonly distance: number; readonly meters: number } {
  let nearestMeters = Number.POSITIVE_INFINITY;
  let nearestDistance = 0;
  for (let index = 1; index < path.points.length; index += 1) {
    const start = path.points[index - 1];
    const end = path.points[index];
    if (!start || !end) continue;
    const deltaX = end[0] - start[0];
    const deltaY = end[1] - start[1];
    const ratio = Math.min(
      1,
      Math.max(
        0,
        ((point[0] - start[0]) * deltaX + (point[1] - start[1]) * deltaY) /
          (deltaX ** 2 + deltaY ** 2 || 1),
      ),
    );
    const meters = Math.hypot(
      point[0] - start[0] - deltaX * ratio,
      point[1] - start[1] - deltaY * ratio,
    );
    if (meters >= nearestMeters) continue;
    nearestMeters = meters;
    nearestDistance = (path.distances[index - 1] ?? 0) + Math.hypot(deltaX, deltaY) * ratio;
  }
  return { distance: nearestDistance, meters: nearestMeters };
}
