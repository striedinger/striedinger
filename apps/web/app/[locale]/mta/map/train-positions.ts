import type { LiveTrain, TrackSegment, TrainStop } from "./types";

import { groupRoutesByColor } from "../route-colors";

type Coordinate = readonly [number, number];

export interface TrackGeometry {
  readonly stationPoints: ReadonlyMap<string, Coordinate>;
  readonly segmentPaths: ReadonlyMap<string, ReadonlyArray<Coordinate>>;
  readonly trackOffsets: ReadonlyMap<string, number>;
}

export interface TrackPoint {
  readonly coordinate: Coordinate;
  readonly bearing: number;
  readonly trackOffset: number;
}

interface TrainPathPoint {
  readonly coordinate: Coordinate;
  readonly distance: number;
  readonly trackOffset: number;
}

export interface TrainPath {
  readonly points: readonly TrainPathPoint[];
  readonly stationDistances: readonly number[];
}

export interface TrainPosition extends TrackPoint {
  readonly path: TrainPath;
  readonly distance: number;
  readonly isStopped: boolean;
  readonly nextStationId: string;
}

export interface StationDeparture {
  readonly trainId: string;
  readonly route: string;
  readonly direction: "N" | "S";
  readonly destination: string;
  readonly arrivalSeconds: number;
}

const maximumDwellSeconds = 25;
const visibleAfterLastStopSeconds = 90;
const metersPerDegree = 111_320;
const longitudeScale = Math.cos((40.73 * Math.PI) / 180);
const pathByTrain = new WeakMap<LiveTrain, TrainPath>();

export function createTrackGeometry(
  stations: ReadonlyArray<{
    readonly id: string;
    readonly latitude: number;
    readonly longitude: number;
  }>,
  segments: readonly TrackSegment[],
): TrackGeometry {
  return {
    stationPoints: new Map(
      stations.map(function toPoint(station) {
        return [station.id, [station.longitude, station.latitude] as const];
      }),
    ),
    segmentPaths: new Map(
      segments.map(function toPath(segment) {
        return [segment.key, segment.path];
      }),
    ),
    trackOffsets: new Map(
      segments.flatMap(function toOffsets(segment) {
        const groups = groupRoutesByColor(segment.routes);
        return groups.flatMap(function toGroupOffsets([, routes], index) {
          return routes.map(function toRouteOffset(route) {
            return [`${segment.key}:${route}`, index - (groups.length - 1) / 2] as const;
          });
        });
      }),
    ),
  };
}

export function locateTrain(
  train: LiveTrain,
  nowSeconds: number,
  geometry: TrackGeometry,
): TrainPosition | null {
  const legs = getTimedStops(train, geometry);
  const firstLeg = legs[0];
  const lastLeg = legs.at(-1);
  if (!firstLeg || !lastLeg) return null;
  if (nowSeconds > lastLeg[1] + visibleAfterLastStopSeconds) return null;
  const path = getTrainPath(train, geometry);
  const firstTimedStation = path.stationDistances.length - legs.length;

  function positionAt(distance: number, isStopped: boolean, nextStationId: string) {
    const point = samplePath(path, distance);
    return point ? { ...point, path, distance, isStopped, nextStationId } : null;
  }

  for (const [index, stop] of legs.entries()) {
    const stationDistance = path.stationDistances[firstTimedStation + index] ?? 0;
    const next = legs[index + 1];
    if (!next || nowSeconds <= stop[1]) return positionAt(stationDistance, true, stop[0]);
    if (nowSeconds >= next[1]) continue;
    const gap = Math.max(1, next[1] - stop[1]);
    const dwell = index === 0 && train.origin ? 0 : Math.min(maximumDwellSeconds, gap * 0.2);
    const departure = stop[1] + dwell;
    if (nowSeconds <= departure) return positionAt(stationDistance, true, stop[0]);
    const nextDistance = path.stationDistances[firstTimedStation + index + 1] ?? stationDistance;
    const progress = (nowSeconds - departure) / Math.max(1, next[1] - departure);
    return positionAt(
      stationDistance + (nextDistance - stationDistance) * progress,
      false,
      next[0],
    );
  }
  return null;
}

export function samplePath(path: TrainPath, distance: number): TrackPoint | null {
  const { points } = path;
  const lastIndex = points.length - 1;
  let endIndex = Math.min(1, lastIndex);
  while (endIndex < lastIndex && (points[endIndex]?.distance ?? 0) <= distance) endIndex += 1;
  const end = points[endIndex];
  const start = points[Math.max(0, endIndex - 1)];
  if (!start || !end) return null;
  const length = end.distance - start.distance;
  const ratio = length === 0 ? 0 : (distance - start.distance) / length;
  return {
    coordinate: [
      start.coordinate[0] + (end.coordinate[0] - start.coordinate[0]) * ratio,
      start.coordinate[1] + (end.coordinate[1] - start.coordinate[1]) * ratio,
    ],
    bearing: bearingBetween(start.coordinate, end.coordinate),
    trackOffset: end.trackOffset,
  };
}

export function getStationDepartures(
  trains: readonly LiveTrain[],
  stationIds: readonly string[],
  nowSeconds: number,
): StationDeparture[] {
  return trains
    .flatMap(function findStop(train) {
      const stop = train.stops.find(function isStation(candidate) {
        return stationIds.includes(candidate[0]);
      });
      if (!stop || stop[1] < nowSeconds - 30 || stationIds.includes(train.destination)) return [];
      return [
        {
          trainId: train.id,
          route: train.route,
          direction: train.direction,
          destination: train.destination,
          arrivalSeconds: stop[1],
        },
      ];
    })
    .toSorted(function byArrival<DepartureType extends StationDeparture>(
      first: Readonly<DepartureType>,
      second: Readonly<DepartureType>,
    ) {
      return first.arrivalSeconds - second.arrivalSeconds;
    });
}

export function getUpcomingStops(train: LiveTrain, nowSeconds: number): TrainStop[] {
  return train.stops.filter(function isUpcoming(stop) {
    return stop[1] >= nowSeconds - 30;
  });
}

function getTimedStops(train: LiveTrain, geometry: TrackGeometry): TrainStop[] {
  const stops = train.origin ? [train.origin, ...train.stops] : train.stops;
  return stops.filter(function isMapped(stop) {
    return geometry.stationPoints.has(stop[0]);
  });
}

function getTrainPath(train: LiveTrain, geometry: TrackGeometry): TrainPath {
  const cachedPath = pathByTrain.get(train);
  if (cachedPath) return cachedPath;
  const stationIds = getTimedStops(train, geometry).map(function readStation(stop) {
    return stop[0];
  });
  if (train.approachStationId !== null && geometry.stationPoints.has(train.approachStationId))
    stationIds.unshift(train.approachStationId);
  const path = createTrainPath(stationIds, train.route, geometry);
  pathByTrain.set(train, path);
  return path;
}

export function createTrainPath(
  stationIds: readonly string[],
  route: string,
  geometry: TrackGeometry,
): TrainPath {
  const points: TrainPathPoint[] = [];
  const stationDistances: number[] = [];

  function appendPoint(coordinate: Coordinate, trackOffset: number) {
    const previous = points.at(-1);
    const length = previous ? metersBetween(previous.coordinate, coordinate) : 0;
    if (previous && length === 0) return;
    points.push({ coordinate, distance: (previous?.distance ?? 0) + length, trackOffset });
  }

  for (const [index, stationId] of stationIds.entries()) {
    const previousId = stationIds[index - 1];
    const stationPoint = geometry.stationPoints.get(stationId);
    if (previousId === undefined) {
      if (stationIds.length === 1 && stationPoint) appendPoint(stationPoint, 0);
    } else {
      const isForward = previousId < stationId;
      const key = isForward ? `${previousId}|${stationId}` : `${stationId}|${previousId}`;
      const storedPath = geometry.segmentPaths.get(key);
      const previousPoint = geometry.stationPoints.get(previousId);
      const legPath = storedPath
        ? isForward
          ? storedPath
          : storedPath.toReversed()
        : previousPoint && stationPoint
          ? [previousPoint, stationPoint]
          : [];
      const trackOffset =
        (geometry.trackOffsets.get(`${key}:${route}`) ?? 0) * (isForward ? 1 : -1);
      for (const coordinate of legPath) appendPoint(coordinate, trackOffset);
    }
    stationDistances.push(points.at(-1)?.distance ?? 0);
  }
  return { points, stationDistances };
}

function metersBetween(start: Coordinate, end: Coordinate): number {
  return Math.hypot((end[0] - start[0]) * longitudeScale, end[1] - start[1]) * metersPerDegree;
}

function bearingBetween(start: Coordinate, end: Coordinate): number {
  const degrees =
    (Math.atan2((end[0] - start[0]) * longitudeScale, end[1] - start[1]) * 180) / Math.PI;
  return (degrees + 360) % 360;
}
