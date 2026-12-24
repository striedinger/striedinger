import type { SimulatedTrain } from "./train-simulator";

import { toLocalPoint, type LocalPoint } from "./local-space";
import { samplePath, sampleTrack } from "./train-positions";

export interface TrainScale {
  readonly width: number;
  readonly widthMeters: number;
  readonly carAspect: number;
  readonly metersPerPixel: number;
  readonly trackSpacingMeters: number;
  readonly trackDetail: number;
  readonly isDetailed: boolean;
}

export interface TrainShape {
  readonly carCount: number;
  readonly carMeters: number;
  readonly carPitchMeters: number;
  readonly lengthMeters: number;
}

const innerTrackOffset = 0.62;
const outerTrackShift = 1.23;

const detailedZoom = 13.5;
const carGap = 0.1;
const directionReachMeters = 14;
const defaultConsist = { cars: 8, meters: 155 };
const consists: Readonly<Record<string, { readonly cars: number; readonly meters: number }>> = {
  "1": { cars: 10, meters: 156 },
  "2": { cars: 10, meters: 156 },
  "3": { cars: 10, meters: 156 },
  "4": { cars: 10, meters: 156 },
  "5": { cars: 10, meters: 156 },
  "6": { cars: 10, meters: 156 },
  "7": { cars: 11, meters: 172 },
  A: { cars: 8, meters: 183 },
  B: { cars: 8, meters: 183 },
  D: { cars: 8, meters: 183 },
  E: { cars: 10, meters: 183 },
  F: { cars: 10, meters: 183 },
  G: { cars: 5, meters: 92 },
  J: { cars: 8, meters: 147 },
  L: { cars: 8, meters: 147 },
  M: { cars: 8, meters: 147 },
  N: { cars: 8, meters: 183 },
  Q: { cars: 8, meters: 183 },
  R: { cars: 10, meters: 183 },
  S: { cars: 4, meters: 70 },
  SI: { cars: 4, meters: 92 },
  W: { cars: 8, meters: 183 },
  Z: { cars: 8, meters: 147 },
};
const widthStops = [
  [9, 3],
  [11, 4.5],
  [13, 6],
  [14, 8],
  [15, 10],
  [16, 12],
  [17, 14],
  [18, 16],
  [19, 27],
] as const;
const aspectStops = [
  [14, 3.2],
  [16, 3.8],
  [17, 4.4],
  [18, 5.2],
  [19, 5.8],
] as const;
const trackSpacingStops = [
  [9, 1.2],
  [13, 3],
  [16, 6],
  [17, 3],
] as const;

function interpolateZoom(
  stops: ReadonlyArray<readonly [zoom: number, value: number]>,
  zoom: number,
): number {
  const endIndex = stops.findIndex(function isAbove(stop) {
    return stop[0] > zoom;
  });
  const end = stops[endIndex];
  const start = stops[endIndex - 1];
  if (!end) return stops.at(-1)?.[1] ?? 0;
  if (!start) return end[1];
  const ratio = (1.5 ** (zoom - start[0]) - 1) / (1.5 ** (end[0] - start[0]) - 1);
  return start[1] + (end[1] - start[1]) * ratio;
}

export function smoothStep(start: number, end: number, value: number): number {
  const ratio = Math.min(1, Math.max(0, (value - start) / (end - start)));
  return ratio * ratio * (3 - 2 * ratio);
}

export function getTrainScale(zoom: number): TrainScale {
  const metersPerPixel = (78_271.5 * Math.cos((40.73 * Math.PI) / 180)) / 2 ** zoom;
  const width = interpolateZoom(widthStops, zoom);
  return {
    width,
    widthMeters: width * metersPerPixel,
    carAspect: interpolateZoom(aspectStops, zoom),
    metersPerPixel,
    trackSpacingMeters: interpolateZoom(trackSpacingStops, zoom) * metersPerPixel,
    trackDetail: smoothStep(15.5, 16.5, zoom),
    isDetailed: zoom >= detailedZoom,
  };
}

export function getTrainShape(route: string, scale: TrainScale): TrainShape {
  const consist = consists[route] ?? defaultConsist;
  const carMeters = scale.widthMeters * scale.carAspect;
  const carPitchMeters = carMeters + scale.widthMeters * carGap;
  const carCount = scale.isDetailed
    ? Math.min(consist.cars, Math.max(2, Math.round(consist.meters / carPitchMeters)))
    : 1;
  return {
    carCount,
    carMeters,
    carPitchMeters,
    lengthMeters: carCount * carPitchMeters - scale.widthMeters * carGap,
  };
}

export function placeOnTrack(
  train: SimulatedTrain,
  metersAhead: number,
  scale: TrainScale,
): LocalPoint | null {
  const distance = train.distance + metersAhead;
  const point = samplePath(train.path, distance);
  const behind = samplePath(train.path, distance - directionReachMeters);
  const ahead = samplePath(train.path, distance + directionReachMeters);
  if (!point || !behind || !ahead) return null;
  const center = toLocalPoint(point.coordinate);
  const start = toLocalPoint(behind.coordinate);
  const end = toLocalPoint(ahead.coordinate);
  const length = Math.hypot(end[0] - start[0], end[1] - start[1]) || 1;
  const track = sampleTrack(train.path, distance);
  const shift =
    track.trackOffset * scale.trackSpacingMeters * (1 - scale.trackDetail) +
    (innerTrackOffset + outerTrackShift * track.outerTrack * scale.trackDetail) * scale.widthMeters;
  return [
    center[0] - ((end[1] - start[1]) / length) * shift,
    center[1] + ((end[0] - start[0]) / length) * shift,
  ];
}
