import type { LiveTrain, LiveTrainSnapshot, TrackSegment, TrainStop } from "./types";

import { groupRoutesByColor } from "../route-colors";
import { toLocalPoint, type LocalPoint } from "./local-space";

type Coordinate = readonly [number, number];

export interface TrackGeometry {
  readonly stationPoints: ReadonlyMap<string, Coordinate>;
  readonly segmentPaths: ReadonlyMap<string, ReadonlyArray<Coordinate>>;
  readonly trackOffsets: ReadonlyMap<string, number>;
  readonly localKeys: ReadonlySet<string>;
}

export interface TrackPoint {
  readonly coordinate: Coordinate;
  readonly local: LocalPoint;
  readonly bearing: number;
}

interface TrainPathLeg {
  readonly key: string;
  readonly isForward: boolean;
  readonly trackOffset: number;
  readonly isOuterTrack: boolean;
}

interface TrainPathPoint {
  readonly coordinate: Coordinate;
  readonly local: LocalPoint;
  readonly distance: number;
}

export interface TrainPath {
  readonly points: readonly TrainPathPoint[];
  readonly legs: readonly TrainPathLeg[];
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
const accelerationMetersPerSecond = 1.1;
const slowestCruiseSpeed = 7;
const laneChangeMeters = 90;
const visibleAfterLastStopSeconds = 90;
const metersPerDegree = 111_320;
const longitudeScale = Math.cos((40.73 * Math.PI) / 180);
const maximumMappedStops = 14;
const maximumSharedPaths = 2_000;
const pathByTrain = new WeakMap<LiveTrain, TrainPath>();
const sharedPathsByGeometry = new WeakMap<TrackGeometry, Map<string, TrainPath>>();

export function createTrackGeometry(
  stations: ReadonlyArray<{
    readonly id: string;
    readonly latitude: number;
    readonly longitude: number;
  }>,
  segments: readonly TrackSegment[],
  localKeys: ReadonlySet<string> = new Set(),
): TrackGeometry {
  return {
    localKeys,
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
    const nextDistance = path.stationDistances[firstTimedStation + index + 1] ?? stationDistance;
    const departure = Math.max(
      stop[1] + dwell,
      next[1] - getSlowestRunSeconds(nextDistance - stationDistance),
    );
    if (nowSeconds <= departure) return positionAt(stationDistance, true, stop[0]);
    const progress = getRunProgress(
      nowSeconds - departure,
      Math.max(1, next[1] - departure),
      nextDistance - stationDistance,
    );
    return positionAt(
      stationDistance + (nextDistance - stationDistance) * progress,
      false,
      next[0],
    );
  }
  return null;
}

function getSlowestRunSeconds(meters: number): number {
  return meters / slowestCruiseSpeed + slowestCruiseSpeed / accelerationMetersPerSecond;
}

function getRunProgress(elapsedSeconds: number, runSeconds: number, meters: number): number {
  const discriminant = runSeconds ** 2 - (4 * meters) / accelerationMetersPerSecond;
  const rampSeconds =
    discriminant > 0 ? (runSeconds - Math.sqrt(discriminant)) / 2 : runSeconds / 2;
  const cruiseSpeed = 1 / (runSeconds - rampSeconds);
  if (elapsedSeconds < rampSeconds) return (cruiseSpeed * elapsedSeconds ** 2) / (2 * rampSeconds);
  const remainingSeconds = Math.max(0, runSeconds - elapsedSeconds);
  if (remainingSeconds < rampSeconds)
    return 1 - (cruiseSpeed * remainingSeconds ** 2) / (2 * rampSeconds);
  return cruiseSpeed * (elapsedSeconds - rampSeconds / 2);
}

export function getLegIndex(path: TrainPath, distance: number): number {
  let index = 0;
  while (index < path.legs.length - 1 && (path.stationDistances[index + 1] ?? 0) <= distance)
    index += 1;
  return index;
}

export function sampleTrack(
  path: TrainPath,
  distance: number,
): { readonly outerTrack: number; readonly trackOffset: number } {
  const index = getLegIndex(path, distance);
  const leg = path.legs[index];
  if (!leg) return { outerTrack: 0, trackOffset: 0 };
  const start = path.stationDistances[index] ?? 0;
  const end = path.stationDistances[index + 1] ?? 0;
  const isNearStart = distance - start < end - distance;
  const neighbor = path.legs[index + (isNearStart ? -1 : 1)] ?? leg;
  const reach = Math.min(1, Math.abs(distance - (isNearStart ? start : end)) / laneChangeMeters);
  const share = 0.5 + 0.5 * reach * reach * (3 - 2 * reach);
  return {
    outerTrack: Number(leg.isOuterTrack) * share + Number(neighbor.isOuterTrack) * (1 - share),
    trackOffset: leg.trackOffset * share + neighbor.trackOffset * (1 - share),
  };
}

export function findNearestDistance(path: TrainPath, coordinate: Coordinate): number | null {
  let nearestMeters = 250;
  let nearestDistance: number | null = null;
  for (const [index, end] of path.points.entries()) {
    const start = path.points[index - 1];
    if (!start) continue;
    const deltaX = (end.coordinate[0] - start.coordinate[0]) * longitudeScale;
    const deltaY = end.coordinate[1] - start.coordinate[1];
    const offsetX = (coordinate[0] - start.coordinate[0]) * longitudeScale;
    const offsetY = coordinate[1] - start.coordinate[1];
    const ratio = Math.min(
      1,
      Math.max(0, (offsetX * deltaX + offsetY * deltaY) / (deltaX ** 2 + deltaY ** 2)),
    );
    const meters = Math.hypot(offsetX - deltaX * ratio, offsetY - deltaY * ratio) * metersPerDegree;
    if (meters >= nearestMeters) continue;
    nearestMeters = meters;
    nearestDistance = start.distance + (end.distance - start.distance) * ratio;
  }
  return nearestDistance;
}

function findSpan(path: TrainPath, distance: number) {
  const { points } = path;
  const lastIndex = points.length - 1;
  let endIndex = Math.min(1, lastIndex);
  let highestIndex = lastIndex;
  while (endIndex < highestIndex) {
    const middleIndex = Math.floor((endIndex + highestIndex) / 2);
    if ((points[middleIndex]?.distance ?? 0) <= distance) endIndex = middleIndex + 1;
    else highestIndex = middleIndex;
  }
  const end = points[endIndex];
  const start = points[Math.max(0, endIndex - 1)];
  if (!start || !end) return null;
  const length = end.distance - start.distance;
  return { start, end, ratio: length === 0 ? 0 : (distance - start.distance) / length };
}

function mixPoints(start: Coordinate, end: Coordinate, ratio: number): Coordinate {
  return [start[0] + (end[0] - start[0]) * ratio, start[1] + (end[1] - start[1]) * ratio];
}

export function samplePathPoint(path: TrainPath, distance: number): LocalPoint | null {
  const span = findSpan(path, distance);
  return span && mixPoints(span.start.local, span.end.local, span.ratio);
}

export function samplePath(path: TrainPath, distance: number): TrackPoint | null {
  const span = findSpan(path, distance);
  if (!span) return null;
  const { start, end, ratio } = span;
  return {
    coordinate: mixPoints(start.coordinate, end.coordinate, ratio),
    local: mixPoints(start.local, end.local, ratio),
    bearing: bearingBetween(start.coordinate, end.coordinate),
  };
}

export function findTrain(
  snapshot: LiveTrainSnapshot | null | undefined,
  trainId: string,
): LiveTrain | undefined {
  function isTrain(candidate: LiveTrain) {
    return candidate.id === trainId;
  }
  return snapshot?.trains.find(isTrain) ?? snapshot?.waitingTrains.find(isTrain);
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
  const nextStops = train.stops.slice(0, maximumMappedStops);
  const stops = train.origin ? [train.origin, ...nextStops] : nextStops;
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
  const sharedPaths = sharedPathsByGeometry.get(geometry) ?? new Map<string, TrainPath>();
  sharedPathsByGeometry.set(geometry, sharedPaths);
  const key = `${train.route}:${stationIds.join(" ")}`;
  const path = sharedPaths.get(key) ?? createTrainPath(stationIds, train.route, geometry);
  if (sharedPaths.size >= maximumSharedPaths) sharedPaths.clear();
  sharedPaths.set(key, path);
  pathByTrain.set(train, path);
  return path;
}

function createTrainPath(
  stationIds: readonly string[],
  route: string,
  geometry: TrackGeometry,
): TrainPath {
  const points: TrainPathPoint[] = [];
  const stationDistances: number[] = [];
  const legs: TrainPathLeg[] = [];

  function appendPoint(coordinate: Coordinate) {
    const previous = points.at(-1);
    const length = previous ? metersBetween(previous.coordinate, coordinate) : 0;
    if (previous && length === 0) return;
    points.push({
      coordinate,
      local: toLocalPoint(coordinate),
      distance: (previous?.distance ?? 0) + length,
    });
  }

  for (const [index, stationId] of stationIds.entries()) {
    const previousId = stationIds[index - 1];
    const stationPoint = geometry.stationPoints.get(stationId);
    if (previousId === undefined) {
      if (stationIds.length === 1 && stationPoint) appendPoint(stationPoint);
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
      legs.push({
        key,
        isForward,
        trackOffset: (geometry.trackOffsets.get(`${key}:${route}`) ?? 0) * (isForward ? 1 : -1),
        isOuterTrack: geometry.localKeys.has(key),
      });
      for (const coordinate of legPath) appendPoint(coordinate);
    }
    stationDistances.push(points.at(-1)?.distance ?? 0);
  }
  return { points, legs, stationDistances };
}

function metersBetween(start: Coordinate, end: Coordinate): number {
  return Math.hypot((end[0] - start[0]) * longitudeScale, end[1] - start[1]) * metersPerDegree;
}

function bearingBetween(start: Coordinate, end: Coordinate): number {
  const degrees =
    (Math.atan2((end[0] - start[0]) * longitudeScale, end[1] - start[1]) * 180) / Math.PI;
  return (degrees + 360) % 360;
}
