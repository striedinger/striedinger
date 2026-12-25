import type { LiveFerry } from "./types";

import { toLocalPoint, type LocalPoint } from "./local-space";

export interface SimulatedFerry {
  readonly ferry: LiveFerry;
  readonly position: LocalPoint;
  readonly heading: number;
  readonly speed: number;
}

interface FerryState extends SimulatedFerry {
  readonly target: LocalPoint;
  readonly targetTime: number;
  readonly arrivalTime: number;
}

const shortestLegSeconds = 9;
const longestLegSeconds = 25;
const legMarginSeconds = 2;
const furthestLegMeters = 1_500;
const shortestTurningLegMeters = 18;
const degreesPerSecond = 14;
const longestStepSeconds = 3;

export function turnToward(heading: number, wanted: number, largestTurn: number): number {
  const difference = ((wanted - heading + 540) % 360) - 180;
  const turn = Math.min(largestTurn, Math.max(-largestTurn, difference));
  return (heading + turn + 360) % 360;
}

export function createFerrySimulator(): {
  readonly step: (
    ferries: readonly LiveFerry[],
    nowSeconds: number,
  ) => ReadonlyMap<string, SimulatedFerry>;
} {
  let states = new Map<string, FerryState>();
  let lastStepSeconds = Number.NEGATIVE_INFINITY;

  function sailFerry(ferry: LiveFerry, nowSeconds: number): FerryState {
    const elapsedSeconds = nowSeconds - lastStepSeconds;
    const fix = toLocalPoint([ferry.longitude, ferry.latitude]);
    const previous = elapsedSeconds > longestStepSeconds ? undefined : states.get(ferry.id);
    const arrived = {
      ferry,
      position: fix,
      heading: ferry.heading,
      speed: ferry.speed,
      target: fix,
      targetTime: nowSeconds,
      arrivalTime: nowSeconds,
    };
    if (!previous) return arrived;
    const hasNewFix = previous.target[0] !== fix[0] || previous.target[1] !== fix[1];
    const targetTime = hasNewFix ? nowSeconds : previous.targetTime;
    const arrivalTime = hasNewFix
      ? nowSeconds +
        Math.min(
          longestLegSeconds,
          Math.max(shortestLegSeconds, nowSeconds - previous.targetTime + legMarginSeconds),
        )
      : previous.arrivalTime;
    const deltaX = fix[0] - previous.position[0];
    const deltaY = fix[1] - previous.position[1];
    const meters = Math.hypot(deltaX, deltaY);
    if (meters > furthestLegMeters) return arrived;
    const remainingSeconds = arrivalTime - lastStepSeconds;
    const ratio = remainingSeconds > 0 ? Math.min(1, elapsedSeconds / remainingSeconds) : 1;
    const wantedHeading =
      meters > shortestTurningLegMeters
        ? (Math.atan2(deltaX, -deltaY) * 180) / Math.PI
        : previous.heading;
    return {
      ferry,
      position: [previous.position[0] + deltaX * ratio, previous.position[1] + deltaY * ratio],
      heading: turnToward(previous.heading, wantedHeading, degreesPerSecond * elapsedSeconds),
      speed: previous.speed + (ferry.speed - previous.speed) * Math.min(1, elapsedSeconds / 4),
      target: fix,
      targetTime,
      arrivalTime,
    };
  }

  return {
    step(ferries, nowSeconds) {
      states = new Map(
        ferries.map(function toState(ferry) {
          return [ferry.id, sailFerry(ferry, nowSeconds)] as const;
        }),
      );
      lastStepSeconds = nowSeconds;
      return states;
    },
  };
}
