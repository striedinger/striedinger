import {
  toCoordinate,
  toLocalPoint,
  type LocalPoint,
} from "../../app/[locale]/mta/map/local-space";
import { decodePolyline, encodePolyline } from "./polyline";

export interface BusShape {
  readonly direction: number;
  readonly headsign: string;
  readonly polyline: string;
}

interface BusFix {
  readonly longitude: number;
  readonly latitude: number;
  readonly bearing: number | null;
  readonly direction: number | null;
}

interface MatchedBus {
  readonly headsign: string;
  readonly path: string;
}

const pathMeters = 600;
const furthestStreetMeters = 45;
const degreesPerPenaltyMeter = 3;
const wrongDirectionPenaltyMeters = 25;
const decodedPaths = new Map<string, readonly LocalPoint[]>();

function readPath(polyline: string): readonly LocalPoint[] {
  const known = decodedPaths.get(polyline);
  if (known) return known;
  const path = decodePolyline(polyline).map(function toLocal(point) {
    return toLocalPoint(point);
  });
  decodedPaths.set(polyline, path);
  return path;
}

function measureTurn(first: number, second: number): number {
  const difference = Math.abs(first - second) % 360;
  return Math.min(difference, 360 - difference);
}

export function matchBusToStreet(shapes: readonly BusShape[], fix: BusFix): MatchedBus | null {
  const [busX, busY] = toLocalPoint([fix.longitude, fix.latitude]);
  let lowestScore = Number.POSITIVE_INFINITY;
  let match: {
    readonly shape: BusShape;
    readonly path: readonly LocalPoint[];
    readonly index: number;
    readonly point: LocalPoint;
  } | null = null;
  for (const shape of shapes) {
    const path = readPath(shape.polyline);
    const shapePenalty =
      fix.direction === null || fix.direction === shape.direction ? 0 : wrongDirectionPenaltyMeters;
    for (let index = 1; index < path.length; index += 1) {
      const start = path[index - 1];
      const end = path[index];
      if (!start || !end) continue;
      const deltaX = end[0] - start[0];
      const deltaY = end[1] - start[1];
      const ratio = Math.min(
        1,
        Math.max(
          0,
          ((busX - start[0]) * deltaX + (busY - start[1]) * deltaY) /
            (deltaX ** 2 + deltaY ** 2 || 1),
        ),
      );
      const point: LocalPoint = [start[0] + deltaX * ratio, start[1] + deltaY * ratio];
      const meters = Math.hypot(busX - point[0], busY - point[1]);
      if (meters > furthestStreetMeters || meters + shapePenalty >= lowestScore) continue;
      const turn =
        fix.bearing === null
          ? 0
          : measureTurn(fix.bearing, (Math.atan2(-deltaY, deltaX) * 180) / Math.PI);
      const score = meters + shapePenalty + turn / degreesPerPenaltyMeter;
      if (score >= lowestScore) continue;
      lowestScore = score;
      match = { shape, path, index, point };
    }
  }
  if (!match) return null;

  const points: LocalPoint[] = [match.point];
  let remaining = pathMeters;
  for (let index = match.index - 1; index >= 0 && remaining > 0; index -= 1) {
    const next = points.at(-1);
    const point = match.path[index];
    if (!next || !point) break;
    const length = Math.hypot(point[0] - next[0], point[1] - next[1]);
    if (length === 0) continue;
    const ratio = Math.min(1, remaining / length);
    points.push([next[0] + (point[0] - next[0]) * ratio, next[1] + (point[1] - next[1]) * ratio]);
    remaining -= length;
  }
  return {
    headsign: match.shape.headsign,
    path: encodePolyline(
      points.toReversed().map(function toPosition(point) {
        return toCoordinate(point);
      }),
    ),
  };
}
