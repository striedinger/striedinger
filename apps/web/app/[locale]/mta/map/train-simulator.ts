import type { LiveTrain } from "./types";

import {
  findNearestDistance,
  getLegIndex,
  locateTrain,
  samplePath,
  type TrackGeometry,
  type TrainPath,
} from "./train-positions";

export interface SimulatedTrain {
  readonly train: LiveTrain;
  readonly path: TrainPath;
  readonly distance: number;
}

interface TrainState extends SimulatedTrain {
  readonly targetDistance: number;
  readonly speed: number;
}

interface TrackOccupant {
  readonly trainId: string;
  readonly position: number;
}

const headwayMeters = 190;
const longestStepSeconds = 2;
const furthestCorrectionMeters = 1_500;
const fastestCatchUpSpeed = 30;

export function createTrainSimulator(geometry: TrackGeometry): {
  readonly step: (
    trains: readonly LiveTrain[],
    nowSeconds: number,
  ) => ReadonlyMap<string, SimulatedTrain>;
} {
  let states = new Map<string, TrainState>();
  let lastStepSeconds = Number.NEGATIVE_INFINITY;

  function advanceTrain(
    train: LiveTrain,
    nowSeconds: number,
    elapsedSeconds: number,
  ): TrainState | null {
    const target = locateTrain(train, nowSeconds, geometry);
    if (!target) return null;
    const { path, distance: targetDistance } = target;
    const previous = elapsedSeconds > longestStepSeconds ? undefined : states.get(train.id);
    const arrived = { train, path, distance: targetDistance, targetDistance, speed: 0 };
    if (!previous) return arrived;
    const isSamePath = previous.path === path;
    let distance = previous.distance;
    if (!isSamePath) {
      const shown = samplePath(previous.path, previous.distance);
      const matched = shown ? findNearestDistance(path, shown.coordinate) : null;
      if (matched === null) return arrived;
      distance = matched;
    }
    const gap = targetDistance - distance;
    if (Math.abs(gap) > furthestCorrectionMeters) return arrived;
    const speed =
      previous.train === train && elapsedSeconds > 0
        ? Math.max(0, (targetDistance - previous.targetDistance) / elapsedSeconds)
        : previous.speed;
    const catchUpSpeed = Math.min(speed + 1 + gap / 8, Math.max(speed, fastestCatchUpSpeed));
    distance +=
      gap > 0 ? Math.min(gap, catchUpSpeed * elapsedSeconds) : speed * 0.35 * elapsedSeconds;
    return { train, path, distance, targetDistance, speed };
  }

  function keepHeadway(nextStates: ReadonlyMap<string, TrainState>): Map<string, TrainState> {
    const occupantsByTrack = new Map<string, TrackOccupant[]>();
    for (const [trainId, state] of nextStates) {
      const legIndex = getLegIndex(state.path, state.distance);
      for (const index of [legIndex, legIndex - 1]) {
        const leg = state.path.legs[index];
        if (!leg) continue;
        const track = `${leg.key}:${leg.isForward ? "forward" : "back"}`;
        const occupants = occupantsByTrack.get(track) ?? [];
        occupants.push({
          trainId,
          position: state.distance - (state.path.stationDistances[index] ?? 0),
        });
        occupantsByTrack.set(track, occupants);
      }
    }
    const spacedStates = new Map(nextStates);
    for (const occupants of occupantsByTrack.values()) {
      const ordered = occupants.toSorted(function byPosition(first, second) {
        return second.position - first.position;
      });
      let limit = Number.POSITIVE_INFINITY;
      for (const { trainId, position } of ordered) {
        const state = spacedStates.get(trainId);
        if (!state) continue;
        const excess = Math.max(0, position - limit);
        limit = position - excess - headwayMeters;
        if (excess === 0) continue;
        const previous = states.get(trainId);
        const furthestBack = previous?.path === state.path ? previous.distance : 0;
        const distance = Math.max(furthestBack, state.distance - excess);
        if (distance < state.distance)
          spacedStates.set(trainId, {
            train: state.train,
            path: state.path,
            distance,
            targetDistance: state.targetDistance,
            speed: state.speed,
          });
      }
    }
    return spacedStates;
  }

  return {
    step(trains, nowSeconds) {
      const elapsedSeconds = nowSeconds - lastStepSeconds;
      const nextStates = new Map<string, TrainState>();
      for (const train of trains) {
        const state = advanceTrain(train, nowSeconds, elapsedSeconds);
        if (state) nextStates.set(train.id, state);
      }
      states = keepHeadway(nextStates);
      lastStepSeconds = nowSeconds;
      return states;
    },
  };
}
