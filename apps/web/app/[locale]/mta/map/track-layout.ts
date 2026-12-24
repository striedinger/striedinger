import type { TrackSegment } from "./types";

import { getRouteColor } from "../route-colors";
import { toCoordinate, toLocalPoint, type LocalPoint } from "./local-space";

interface LayoutStation {
  readonly id: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly routes: readonly string[];
}

export interface TrackLayout {
  readonly expressKeys: ReadonlySet<string>;
  readonly localKeys: ReadonlySet<string>;
}

interface LayoutPlace {
  readonly id: string;
  readonly point: LocalPoint;
  readonly colors: readonly string[];
}

const sharedTrackMeters = 45;
const cornerMeters = 45;
const curveSteps = 5;

function readColor(route: string): string {
  return getRouteColor(route);
}

function toLocalPath(path: TrackSegment["path"]): LocalPoint[] {
  return path.map(function toPoint(coordinate) {
    return toLocalPoint(coordinate);
  });
}

function distanceToPath(point: LocalPoint, path: readonly LocalPoint[]): number {
  let nearest = Number.POSITIVE_INFINITY;
  for (const [index, end] of path.entries()) {
    const start = path[index - 1];
    if (!start) continue;
    const deltaX = end[0] - start[0];
    const deltaY = end[1] - start[1];
    const lengthSquared = deltaX ** 2 + deltaY ** 2 || 1;
    const ratio = Math.min(
      1,
      Math.max(
        0,
        ((point[0] - start[0]) * deltaX + (point[1] - start[1]) * deltaY) / lengthSquared,
      ),
    );
    nearest = Math.min(
      nearest,
      Math.hypot(point[0] - start[0] - deltaX * ratio, point[1] - start[1] - deltaY * ratio),
    );
  }
  return nearest;
}

export function createTrackLayout(
  stations: readonly LayoutStation[],
  segments: readonly TrackSegment[],
): TrackLayout {
  const expressKeys = new Set<string>();
  const localKeys = new Set<string>();
  const places = stations.map(function toPlace(station): LayoutPlace {
    return {
      id: station.id,
      point: toLocalPoint([station.longitude, station.latitude]),
      colors: station.routes.map(readColor),
    };
  });
  const tracks = segments.map(function toTrack(segment) {
    const [startId = "", endId = ""] = segment.key.split("|");
    return { segment, startId, endId, path: toLocalPath(segment.path) };
  });
  for (const { segment, startId, endId, path } of tracks) {
    const colors = segment.routes.map(readColor);
    const eastings = path.map(function readEasting(point) {
      return point[0];
    });
    const southings = path.map(function readSouthing(point) {
      return point[1];
    });
    const west = Math.min(...eastings) - sharedTrackMeters;
    const east = Math.max(...eastings) + sharedTrackMeters;
    const north = Math.min(...southings) - sharedTrackMeters;
    const south = Math.max(...southings) + sharedTrackMeters;
    const passedStations = places.filter(function isPassed({ id, point, colors: stationColors }) {
      return (
        id !== startId &&
        id !== endId &&
        point[0] > west &&
        point[0] < east &&
        point[1] > north &&
        point[1] < south &&
        colors.some(function isShared(color) {
          return stationColors.includes(color);
        }) &&
        distanceToPath(point, path) < sharedTrackMeters
      );
    });
    if (passedStations.length === 0) continue;
    expressKeys.add(segment.key);
    const corridor = new Set([
      startId,
      endId,
      ...passedStations.map(function readId(place) {
        return place.id;
      }),
    ]);
    for (const track of tracks)
      if (
        track.segment.key !== segment.key &&
        corridor.has(track.startId) &&
        corridor.has(track.endId)
      )
        localKeys.add(track.segment.key);
  }
  return { expressKeys, localKeys };
}

export function smoothPath(
  path: ReadonlyArray<readonly [number, number]>,
): ReadonlyArray<readonly [number, number]> {
  const points = toLocalPath(path);
  return path.flatMap(function roundCorner(coordinate, index) {
    const before = points[index - 1];
    const corner = points[index];
    const after = points[index + 1];
    if (!before || !corner || !after) return [coordinate];
    const lengthBefore = Math.hypot(corner[0] - before[0], corner[1] - before[1]);
    const lengthAfter = Math.hypot(after[0] - corner[0], after[1] - corner[1]);
    if (lengthBefore < 1 || lengthAfter < 1) return [coordinate];
    const startRatio = Math.min(cornerMeters / lengthBefore, 0.48);
    const endRatio = Math.min(cornerMeters / lengthAfter, 0.48);
    const start = [
      corner[0] + (before[0] - corner[0]) * startRatio,
      corner[1] + (before[1] - corner[1]) * startRatio,
    ] as const;
    const end = [
      corner[0] + (after[0] - corner[0]) * endRatio,
      corner[1] + (after[1] - corner[1]) * endRatio,
    ] as const;
    return Array.from({ length: curveSteps + 1 }, function toCurvePoint(_, step) {
      const progress = step / curveSteps;
      const rest = 1 - progress;
      return toCoordinate([
        rest ** 2 * start[0] + 2 * rest * progress * corner[0] + progress ** 2 * end[0],
        rest ** 2 * start[1] + 2 * rest * progress * corner[1] + progress ** 2 * end[1],
      ]);
    });
  });
}
