import type { LiveBus } from "./types";

import { decodePolyline } from "../../../../lib/mta/polyline";
import { toLocalPoint, type LocalPoint } from "./local-space";

export interface BusPath {
  readonly points: readonly LocalPoint[];
  readonly distances: readonly number[];
  readonly length: number;
}

export interface SimulatedBus {
  readonly bus: LiveBus;
  readonly path: BusPath;
  readonly distance: number;
}

interface BusState extends SimulatedBus {
  readonly speed: number;
}

const settleSeconds = 11;
const fastestSpeed = 22;
const metersPerSecondSquared = 1.3;
const furthestPathGapMeters = 50;
const longestStepSeconds = 2;

function createBusPath(polyline: string): BusPath {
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

export function sampleBusPath(path: BusPath, distance: number): LocalPoint {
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

function findDistance(path: BusPath, point: LocalPoint): number | null {
  let nearestMeters = furthestPathGapMeters;
  let nearestDistance: number | null = null;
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
    if (meters > nearestMeters) continue;
    nearestMeters = meters;
    nearestDistance = (path.distances[index - 1] ?? 0) + Math.hypot(deltaX, deltaY) * ratio;
  }
  return nearestDistance;
}

export function createBusSimulator(): {
  readonly step: (
    buses: readonly LiveBus[],
    nowSeconds: number,
  ) => ReadonlyMap<string, SimulatedBus>;
} {
  let states = new Map<string, BusState>();
  let lastStepSeconds = Number.NEGATIVE_INFINITY;

  function advanceBus(bus: LiveBus, elapsedSeconds: number): BusState {
    const previous = elapsedSeconds > longestStepSeconds ? undefined : states.get(bus.id);
    const isSamePath = previous?.bus.path === bus.path;
    const path = isSamePath ? previous.path : createBusPath(bus.path);
    const arrived = { bus, path, distance: path.length, speed: 0 };
    if (!previous) return arrived;
    const distance = isSamePath
      ? previous.distance
      : findDistance(path, sampleBusPath(previous.path, previous.distance));
    if (distance === null) return arrived;
    const gap = path.length - distance;
    const wantedSpeed = Math.min(fastestSpeed, gap / settleSeconds);
    const speed = Math.min(wantedSpeed, previous.speed + metersPerSecondSquared * elapsedSeconds);
    return { bus, path, distance: distance + speed * elapsedSeconds, speed };
  }

  return {
    step(buses, nowSeconds) {
      const elapsedSeconds = nowSeconds - lastStepSeconds;
      states = new Map(
        buses.map(function toState(bus) {
          return [bus.id, advanceBus(bus, elapsedSeconds)] as const;
        }),
      );
      lastStepSeconds = nowSeconds;
      return states;
    },
  };
}
