import { describe, expect, it } from "vitest";

import type { LiveTrain, TrainStop } from "./types";

import { planTrips, type Trip } from "./trip-planner";

const now = 1_000_000;

function createTrain(id: string, route: string, stops: readonly TrainStop[]): LiveTrain {
  return {
    id,
    route,
    direction: "S",
    destination: stops.at(-1)?.[0] ?? "",
    origin: null,
    approachStationId: null,
    stops,
  };
}

function at(minutes: number): number {
  return now + minutes * 60;
}

function plan(trains: readonly LiveTrain[], walkSeconds: number | null = null): Trip[] {
  return planTrips({
    trains,
    origins: [{ stationId: "A", seconds: 120 }],
    destinations: [{ stationId: "D", seconds: 60 }],
    walkSeconds,
    nowSeconds: now,
    getTransfers(stationId) {
      return stationId === "B" || stationId === "C" ? ["B", "C"] : [stationId];
    },
  });
}

function readRides(trip: Trip | undefined): string[] {
  return (trip?.legs ?? []).flatMap((leg) => (leg.kind === "ride" ? [leg.trainId] : []));
}

const early: TrainStop[] = [
  ["A", at(1)],
  ["D", at(9)],
];
const direct: TrainStop[] = [
  ["A", at(5)],
  ["D", at(30)],
];
const feeder: TrainStop[] = [
  ["A", at(4)],
  ["B", at(10)],
];
const tightConnection: TrainStop[] = [
  ["C", at(12)],
  ["D", at(15)],
];
const safeConnection: TrainStop[] = [
  ["C", at(14)],
  ["D", at(20)],
];

describe("trip planner", () => {
  it("skips a train that leaves before the rider can reach it", () => {
    const [trip] = plan([createTrain("early", "1", early), createTrain("direct", "2", direct)]);
    expect(readRides(trip)).toEqual(["direct"]);
    expect(trip?.startSeconds).toBe(at(3));
    expect(trip?.endSeconds).toBe(at(31));
  });

  it("leaves time to change trains and still offers the direct train", () => {
    const trips = plan([
      createTrain("direct", "2", direct),
      createTrain("feeder", "3", feeder),
      createTrain("tight", "4", tightConnection),
      createTrain("safe", "5", safeConnection),
    ]);
    expect(trips.map((trip) => readRides(trip))).toEqual([["feeder", "safe"], ["direct"]]);
  });

  it("marks connections beyond the live data as estimates", () => {
    const trips = plan([
      createTrain("feeder", "3", feeder),
      createTrain("first", "4", [
        ["C", at(-5)],
        ["D", at(1)],
      ]),
      createTrain("second", "4", [
        ["C", at(5)],
        ["D", at(11)],
      ]),
    ]);
    const lastRide = trips[0]?.legs.findLast((leg) => leg.kind === "ride");
    expect(lastRide).toMatchObject({ isEstimated: true, route: "4" });
    expect(trips[0]?.endSeconds).toBe(at(22));
  });

  it("suggests walking when it is faster than every train", () => {
    const trips = plan([createTrain("direct", "2", direct)], 600);
    expect(trips.map((trip) => trip.key)).toContain("walk");
    expect(trips[0]?.rideCount).toBe(0);
  });

  it("finds nothing when no train connects the places", () => {
    expect(plan([createTrain("feeder", "3", feeder)])).toEqual([]);
  });
});
