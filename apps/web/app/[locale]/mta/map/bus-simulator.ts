import type { LiveBus } from "./types";

import { createLocalPath, findNearestOnPath, sampleLocalPath, type LocalPath } from "./local-path";

export interface SimulatedBus {
  readonly bus: LiveBus;
  readonly path: LocalPath;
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
    const path = isSamePath ? previous.path : createLocalPath(bus.path);
    const arrived = { bus, path, distance: path.length, speed: 0 };
    if (!previous) return arrived;
    const nearest = isSamePath
      ? { distance: previous.distance, meters: 0 }
      : findNearestOnPath(path, sampleLocalPath(previous.path, previous.distance));
    if (nearest.meters > furthestPathGapMeters) return arrived;
    const { distance } = nearest;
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
