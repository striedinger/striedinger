import type { Map as MapLibreMap } from "maplibre-gl";

import type { BusScale, PlacedBus } from "./bus-placement";
import type { PlacedFerry } from "./ferry-placement";
import type { SimulatedTrain } from "./train-simulator";
import type { MapSelection } from "./types";

import { toCoordinate, type LocalPoint } from "./local-space";
import { getTrainShape, placeOnTrack, type TrainScale } from "./train-placement";

interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

interface VehicleFinder {
  readonly findAt: (point: ScreenPoint) => MapSelection | null;
  readonly locate: (vehicle: MapSelection) => LocalPoint | null;
}

export interface FoundVehicle {
  readonly selection: MapSelection;
  readonly pixels: number;
}

const finders = new WeakMap<object, VehicleFinder>();
const smallestReachPixels = 11;

export function registerVehicleFinder<MapType extends MapLibreMap>(
  map: Readonly<MapType>,
  finder: VehicleFinder,
): () => void {
  finders.set(map, finder);
  return function unregisterVehicleFinder() {
    finders.delete(map);
  };
}

export function findVehicleAt<MapType extends MapLibreMap>(
  map: Readonly<MapType>,
  point: ScreenPoint,
): MapSelection | null {
  return finders.get(map)?.findAt(point) ?? null;
}

export function locateVehicle<MapType extends MapLibreMap>(
  map: Readonly<MapType>,
  vehicle: MapSelection,
): [number, number] | null {
  const point = finders.get(map)?.locate(vehicle);
  return point ? toCoordinate(point) : null;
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
): FoundVehicle | null {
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
  return nearestTrainId === null
    ? null
    : { selection: { kind: "train", id: nearestTrainId }, pixels: nearestPixels };
}

export function findNearestBus<MapType extends MapLibreMap>(
  map: Readonly<MapType>,
  buses: readonly PlacedBus[],
  scale: BusScale,
  point: ScreenPoint,
): FoundVehicle | null {
  const reach = (scale.widthMeters * scale.aspect) / 2;
  let nearestPixels = Math.max(smallestReachPixels, scale.width * 0.5 + 5);
  let nearestBus: PlacedBus | null = null;
  function projectEnd(bus: PlacedBus, side: number): ScreenPoint {
    const end: LocalPoint = [
      bus.center[0] + bus.forward[0] * reach * side,
      bus.center[1] + bus.forward[1] * reach * side,
    ];
    return map.project(toCoordinate(end));
  }
  for (const bus of buses) {
    const pixels = distanceToSegment(point, projectEnd(bus, -1), projectEnd(bus, 1));
    if (pixels >= nearestPixels) continue;
    nearestPixels = pixels;
    nearestBus = bus;
  }
  return nearestBus === null
    ? null
    : {
        selection: { kind: "bus", id: nearestBus.id, route: nearestBus.route },
        pixels: nearestPixels,
      };
}

export function findNearestFerry<MapType extends MapLibreMap>(
  map: Readonly<MapType>,
  ferries: readonly PlacedFerry[],
  metersPerPixel: number,
  point: ScreenPoint,
): FoundVehicle | null {
  let nearest: FoundVehicle | null = null;
  for (const ferry of ferries) {
    const [bow, stern] = [0.35, -0.35].map(function projectEnd(side) {
      const reach = ferry.lengthMeters * side;
      return map.project(
        toCoordinate([
          ferry.center[0] + ferry.forward[0] * reach,
          ferry.center[1] + ferry.forward[1] * reach,
        ]),
      );
    });
    if (!bow || !stern) continue;
    const pixels = distanceToSegment(point, bow, stern);
    const reachPixels = Math.max(smallestReachPixels, ferry.widthMeters / metersPerPixel / 2 + 6);
    if (pixels >= reachPixels || (nearest && pixels >= nearest.pixels)) continue;
    nearest = { selection: { kind: "ferry", id: ferry.id, route: ferry.route }, pixels };
  }
  return nearest;
}
