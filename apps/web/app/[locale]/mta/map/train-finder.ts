import type { Map as MapLibreMap } from "maplibre-gl";

import type { SimulatedTrain } from "./train-simulator";

import { toCoordinate } from "./local-space";
import { getTrainShape, placeOnTrack, type TrainScale } from "./train-placement";

interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

type TrainFinder = (point: ScreenPoint) => string | null;

const finders = new WeakMap<object, TrainFinder>();
const smallestReachPixels = 11;

export function registerTrainFinder<MapType extends MapLibreMap>(
  map: Readonly<MapType>,
  finder: TrainFinder,
): () => void {
  finders.set(map, finder);
  return function unregisterTrainFinder() {
    finders.delete(map);
  };
}

export function findTrainAt<MapType extends MapLibreMap>(
  map: Readonly<MapType>,
  point: ScreenPoint,
): string | null {
  return finders.get(map)?.(point) ?? null;
}

function distanceToSegment(point: ScreenPoint, start: ScreenPoint, end: ScreenPoint): number {
  const deltaX = end.x - start.x;
  const deltaY = end.y - start.y;
  const ratio = Math.min(
    1,
    Math.max(
      0,
      ((point.x - start.x) * deltaX + (point.y - start.y) * deltaY) /
        (deltaX ** 2 + deltaY ** 2 || 1),
    ),
  );
  return Math.hypot(point.x - start.x - deltaX * ratio, point.y - start.y - deltaY * ratio);
}

export function findNearestTrain<MapType extends MapLibreMap>(
  map: Readonly<MapType>,
  trains: readonly SimulatedTrain[],
  scale: TrainScale,
  point: ScreenPoint,
): string | null {
  let nearestPixels = Math.max(smallestReachPixels, scale.width * 0.5 + 6);
  let nearestTrainId: string | null = null;
  for (const train of trains) {
    const reach = getTrainShape(train.train.route, scale).lengthMeters / 2;
    let previous: ScreenPoint | null = null;
    for (const fraction of scale.isDetailed ? [-1, -0.5, 0, 0.5, 1] : [-1, 1]) {
      const place = placeOnTrack(train, reach * fraction, scale);
      if (!place) continue;
      const current = map.project(toCoordinate(place));
      const pixels = previous ? distanceToSegment(point, previous, current) : nearestPixels;
      previous = current;
      if (pixels >= nearestPixels) continue;
      nearestPixels = pixels;
      nearestTrainId = train.train.id;
    }
  }
  return nearestTrainId;
}
