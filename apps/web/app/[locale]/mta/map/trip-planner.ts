import type { StationWalk } from "./trip-place";
import type { LiveTrain, TrainStop } from "./types";

interface TripWalk {
  readonly kind: "walk";
  readonly fromStationId: string | null;
  readonly toStationId: string | null;
  readonly startSeconds: number;
  readonly endSeconds: number;
}

interface TripRide {
  readonly kind: "ride";
  readonly trainId: string;
  readonly route: string;
  readonly destination: string;
  readonly isEstimated: boolean;
  readonly stops: readonly TrainStop[];
}

export type TripLeg = TripWalk | TripRide;

export interface Trip {
  readonly key: string;
  readonly startSeconds: number;
  readonly endSeconds: number;
  readonly rideCount: number;
  readonly legs: readonly TripLeg[];
}

interface TripRequest {
  readonly trains: readonly LiveTrain[];
  readonly origins: readonly StationWalk[];
  readonly destinations: readonly StationWalk[];
  readonly walkSeconds: number | null;
  readonly nowSeconds: number;
  readonly getTransfers: (stationId: string) => readonly string[];
}

interface PlannedTrain {
  readonly train: LiveTrain;
  readonly isEstimated: boolean;
}

interface Arrival {
  readonly seconds: number;
  readonly leg: TripLeg;
  readonly previous: Arrival | null;
}

const maximumRides = 4;
const maximumTrips = 4;
const searchPasses = 3;
const transferSeconds = 180;
const platformChangeSeconds = 60;
const estimateHorizonSeconds = 7_200;
const smallestHeadwaySeconds = 120;
const largestHeadwaySeconds = 1_800;
const longestWalkSeconds = 2_400;

function getFinalSeconds(train: LiveTrain): number {
  return train.stops.at(-1)?.[1] ?? 0;
}

function shiftTrain(train: LiveTrain, seconds: number, position: number): PlannedTrain {
  return {
    isEstimated: true,
    train: {
      ...train,
      id: `${train.id}+${position}`,
      stops: train.stops.map(function shiftStop([stationId, time]): TrainStop {
        return [stationId, time + seconds];
      }),
    },
  };
}

function getTypicalHeadway(trains: readonly LiveTrain[]): number | null {
  const gaps = trains
    .slice(1)
    .map(function measureGap(train, index) {
      const previous = trains[index];
      return previous ? getFinalSeconds(train) - getFinalSeconds(previous) : 0;
    })
    .toSorted(function ascending(first, second) {
      return first - second;
    });
  const middle = gaps[Math.floor(gaps.length / 2)];
  return middle === undefined
    ? null
    : Math.min(largestHeadwaySeconds, Math.max(smallestHeadwaySeconds, middle));
}

function extendService(trains: readonly LiveTrain[], nowSeconds: number): PlannedTrain[] {
  const services = new Map<string, LiveTrain[]>();
  for (const train of trains) {
    const key = `${train.route}:${train.direction}:${train.destination}`;
    const service = services.get(key) ?? [];
    service.push(train);
    services.set(key, service);
  }
  const estimatedTrains: PlannedTrain[] = [];
  for (const service of services.values()) {
    const ordered = service.toSorted(function byArrival(first, second) {
      return getFinalSeconds(first) - getFinalSeconds(second);
    });
    const headway = getTypicalHeadway(ordered);
    const lastTrain = ordered.at(-1);
    const firstSeconds = lastTrain?.stops[0]?.[1];
    if (headway === null || !lastTrain || firstSeconds === undefined) continue;
    const copies = Math.max(
      0,
      Math.ceil((nowSeconds + estimateHorizonSeconds - firstSeconds) / headway) - 1,
    );
    for (let position = 1; position <= copies; position += 1)
      estimatedTrains.push(shiftTrain(lastTrain, position * headway, position));
  }
  return [
    ...trains.map(function markLive(train) {
      return { train, isEstimated: false };
    }),
    ...estimatedTrains,
  ];
}

function createWalk(
  fromStationId: string | null,
  toStationId: string | null,
  startSeconds: number,
  endSeconds: number,
): TripWalk {
  return { kind: "walk", fromStationId, toStationId, startSeconds, endSeconds };
}

function boardOrigins(origins: readonly StationWalk[], nowSeconds: number): Map<string, Arrival> {
  return new Map(
    origins.map(function toArrival({ stationId, seconds }) {
      const arrivalSeconds = nowSeconds + seconds;
      return [
        stationId,
        {
          seconds: arrivalSeconds,
          leg: createWalk(null, stationId, nowSeconds, arrivalSeconds),
          previous: null,
        },
      ] as const;
    }),
  );
}

function addTransfers(
  rides: ReadonlyMap<string, Arrival>,
  getTransfers: TripRequest["getTransfers"],
): Map<string, Arrival> {
  const reachable = new Map<string, Arrival>();
  function offer(stationId: string, arrival: Arrival) {
    const known = reachable.get(stationId);
    if (!known || arrival.seconds < known.seconds) reachable.set(stationId, arrival);
  }
  for (const [stationId, arrival] of rides)
    for (const memberId of getTransfers(stationId)) {
      const isSamePlatform = memberId === stationId;
      const seconds = arrival.seconds + (isSamePlatform ? platformChangeSeconds : transferSeconds);
      offer(memberId, {
        seconds,
        leg: createWalk(stationId, memberId, arrival.seconds, seconds),
        previous: arrival,
      });
    }
  return reachable;
}

function rideTrains(
  trains: readonly PlannedTrain[],
  reachable: ReadonlyMap<string, Arrival>,
  best: Map<string, number>,
): Map<string, Arrival> {
  const arrivals = new Map<string, Arrival>();
  for (const { train, isEstimated } of trains) {
    let boardIndex = -1;
    let boarding: Arrival | null = null;
    for (const [index, [stationId, seconds]] of train.stops.entries()) {
      if (boarding && seconds < (best.get(stationId) ?? Number.POSITIVE_INFINITY)) {
        best.set(stationId, seconds);
        arrivals.set(stationId, {
          seconds,
          leg: {
            kind: "ride",
            trainId: train.id,
            route: train.route,
            destination: train.destination,
            isEstimated,
            stops: train.stops.slice(boardIndex, index + 1),
          },
          previous: boarding,
        });
      }
      const waiting = reachable.get(stationId);
      if (!waiting || waiting.seconds > seconds) continue;
      if (boarding && waiting.seconds >= boarding.seconds) continue;
      boarding = waiting;
      boardIndex = index;
    }
  }
  return arrivals;
}

function readLegs(arrival: Arrival): TripLeg[] {
  const legs: TripLeg[] = [];
  let current: Arrival | null = arrival;
  while (current) {
    legs.unshift(current.leg);
    current = current.previous;
  }
  return legs;
}

function delayStart(legs: readonly TripLeg[]): TripLeg[] {
  const [first, second, ...others] = legs;
  if (first?.kind !== "walk" || second?.kind !== "ride") return [...legs];
  const boardSeconds = second.stops[0]?.[1] ?? first.endSeconds;
  const wait = boardSeconds - first.endSeconds;
  return [
    { ...first, startSeconds: first.startSeconds + wait, endSeconds: boardSeconds },
    second,
    ...others,
  ];
}

function createTrip(arrival: Arrival, egress: StationWalk): Trip {
  const endSeconds = arrival.seconds + egress.seconds;
  const legs = delayStart([
    ...readLegs(arrival),
    createWalk(egress.stationId, null, arrival.seconds, endSeconds),
  ]);
  const rides = legs.filter(function isRide(leg) {
    return leg.kind === "ride";
  });
  const [first] = legs;
  return {
    key: rides
      .map(function readRide(ride) {
        return `${ride.trainId}@${ride.stops[0]?.[0] ?? ""}`;
      })
      .join("|"),
    startSeconds: first?.kind === "walk" ? first.startSeconds : endSeconds,
    endSeconds,
    rideCount: rides.length,
    legs,
  };
}

function searchTrips(
  { origins, destinations, getTransfers }: TripRequest,
  trains: readonly PlannedTrain[],
  startSeconds: number,
): Trip[] {
  const trips: Trip[] = [];
  const best = new Map<string, number>();
  let reachable = boardOrigins(origins, startSeconds);
  let earliestEnd = Number.POSITIVE_INFINITY;
  for (let ride = 0; ride < maximumRides && reachable.size > 0; ride += 1) {
    const arrivals = rideTrains(trains, reachable, best);
    let trip: Trip | null = null;
    for (const egress of destinations) {
      const arrival = arrivals.get(egress.stationId);
      if (!arrival || arrival.seconds + egress.seconds >= earliestEnd) continue;
      earliestEnd = arrival.seconds + egress.seconds;
      trip = createTrip(arrival, egress);
    }
    if (trip) trips.push(trip);
    reachable = addTransfers(arrivals, getTransfers);
  }
  return trips;
}

function isWorthShowing(trip: Trip, trips: readonly Trip[]): boolean {
  return !trips.some(function isBetter(other) {
    if (other === trip) return false;
    const isAtLeastAsGood =
      other.startSeconds >= trip.startSeconds &&
      other.endSeconds <= trip.endSeconds &&
      other.rideCount <= trip.rideCount;
    return isAtLeastAsGood && other.key !== trip.key;
  });
}

export function planTrips(request: TripRequest): Trip[] {
  const { trains, walkSeconds, nowSeconds } = request;
  const plannedTrains = extendService(trains, nowSeconds);
  const trips = new Map<string, Trip>();
  let searchSeconds = nowSeconds;
  for (let pass = 0; pass < searchPasses; pass += 1) {
    const found = searchTrips(request, plannedTrains, searchSeconds);
    if (found.length === 0) break;
    for (const trip of found) trips.set(trip.key, trip);
    searchSeconds =
      Math.min(
        ...found.map(function readStart(trip) {
          return trip.startSeconds;
        }),
      ) + 60;
  }
  const candidates = [...trips.values()];
  if (walkSeconds !== null && walkSeconds <= longestWalkSeconds)
    candidates.push({
      key: "walk",
      startSeconds: nowSeconds,
      endSeconds: nowSeconds + walkSeconds,
      rideCount: 0,
      legs: [createWalk(null, null, nowSeconds, nowSeconds + walkSeconds)],
    });
  return candidates
    .filter(function isUseful(trip) {
      return isWorthShowing(trip, candidates);
    })
    .toSorted(function byArrival(first, second) {
      return first.endSeconds - second.endSeconds || first.rideCount - second.rideCount;
    })
    .slice(0, maximumTrips);
}
