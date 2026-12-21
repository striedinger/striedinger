import type { LiveTrain, TrackSegment, TrainStop } from "./types";

type Coordinate = readonly [number, number];

export interface TrackGeometry {
  readonly stationPoints: ReadonlyMap<string, Coordinate>;
  readonly segmentPaths: ReadonlyMap<string, ReadonlyArray<Coordinate>>;
}

export interface TrainPosition {
  readonly coordinate: Coordinate;
  readonly bearing: number;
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
  };
}

export function locateTrain(
  train: LiveTrain,
  nowSeconds: number,
  geometry: TrackGeometry,
): TrainPosition | null {
  const legs: TrainStop[] = train.origin ? [train.origin, ...train.stops] : [...train.stops];
  const firstLeg = legs[0];
  const lastLeg = legs.at(-1);
  if (!firstLeg || !lastLeg) return null;
  if (nowSeconds > lastLeg[1] + visibleAfterLastStopSeconds) return null;
  if (nowSeconds <= firstLeg[1]) return stoppedAt(firstLeg[0], { toward: legs[1]?.[0] }, geometry);
  for (let index = 0; index < legs.length - 1; index += 1) {
    const from = legs[index];
    const to = legs[index + 1];
    if (!from || !to || nowSeconds >= to[1]) continue;
    const gap = Math.max(1, to[1] - from[1]);
    const dwell = index === 0 && train.origin ? 0 : Math.min(maximumDwellSeconds, gap * 0.2);
    const departure = from[1] + dwell;
    if (nowSeconds <= departure) return stoppedAt(from[0], { toward: to[0] }, geometry);
    const point = pointBetweenStations(
      from[0],
      to[0],
      (nowSeconds - departure) / Math.max(1, to[1] - departure),
      geometry,
    );
    return point ? { ...point, isStopped: false, nextStationId: to[0] } : null;
  }
  return stoppedAt(lastLeg[0], { from: legs.at(-2)?.[0] }, geometry);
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

function stoppedAt(
  stationId: string,
  neighbor: { readonly toward?: string | undefined; readonly from?: string | undefined },
  geometry: TrackGeometry,
): TrainPosition | null {
  const coordinate = geometry.stationPoints.get(stationId);
  if (!coordinate) return null;
  const neighborPoint =
    neighbor.toward === undefined
      ? neighbor.from === undefined
        ? null
        : pointBetweenStations(neighbor.from, stationId, 1, geometry)
      : pointBetweenStations(stationId, neighbor.toward, 0, geometry);
  return {
    coordinate,
    bearing: neighborPoint?.bearing ?? 0,
    isStopped: true,
    nextStationId: stationId,
  };
}

function pointBetweenStations(
  fromStationId: string,
  toStationId: string,
  fraction: number,
  geometry: TrackGeometry,
): { readonly coordinate: Coordinate; readonly bearing: number } | null {
  const isForward = fromStationId < toStationId;
  const storedPath = geometry.segmentPaths.get(
    isForward ? `${fromStationId}|${toStationId}` : `${toStationId}|${fromStationId}`,
  );
  const fromPoint = geometry.stationPoints.get(fromStationId);
  const toPoint = geometry.stationPoints.get(toStationId);
  const path = storedPath
    ? isForward
      ? storedPath
      : storedPath.toReversed()
    : fromPoint && toPoint
      ? [fromPoint, toPoint]
      : null;
  if (!path) return null;
  return pointAlongPath(path, Math.min(1, Math.max(0, fraction)));
}

function bearingBetween(start: Coordinate, end: Coordinate): number {
  const longitudeScale = Math.cos((start[1] * Math.PI) / 180);
  const degrees =
    (Math.atan2((end[0] - start[0]) * longitudeScale, end[1] - start[1]) * 180) / Math.PI;
  return (degrees + 360) % 360;
}

function pointAlongPath(
  path: ReadonlyArray<Coordinate>,
  fraction: number,
): { readonly coordinate: Coordinate; readonly bearing: number } | null {
  const lengths: number[] = [];
  let totalLength = 0;
  for (let index = 1; index < path.length; index += 1) {
    const start = path[index - 1];
    const end = path[index];
    const length = start && end ? Math.hypot((end[0] - start[0]) * 0.76, end[1] - start[1]) : 0;
    lengths.push(length);
    totalLength += length;
  }
  let remaining = totalLength * fraction;
  for (let index = 0; index < lengths.length; index += 1) {
    const length = lengths[index] ?? 0;
    const start = path[index];
    const end = path[index + 1];
    if (!start || !end || (length === 0 && index < lengths.length - 1)) continue;
    if (remaining <= length || index === lengths.length - 1) {
      const ratio = length === 0 ? 0 : Math.min(1, remaining / length);
      return {
        coordinate: [
          start[0] + (end[0] - start[0]) * ratio,
          start[1] + (end[1] - start[1]) * ratio,
        ],
        bearing: bearingBetween(start, end),
      };
    }
    remaining -= length;
  }
  return null;
}
