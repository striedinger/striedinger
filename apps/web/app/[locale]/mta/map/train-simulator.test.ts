import { describe, expect, it } from "vitest";

import type { LiveTrain } from "./types";

import { createTrackGeometry } from "./train-positions";
import { createTrainSimulator } from "./train-simulator";

const geometry = createTrackGeometry(
  [
    { id: "A01", latitude: 40, longitude: -74 },
    { id: "A02", latitude: 40.01, longitude: -74 },
    { id: "A03", latitude: 40.02, longitude: -74 },
  ],
  [],
);

function createTrain(id: string, arrivalSeconds: number): LiveTrain {
  return {
    id,
    route: "A",
    direction: "N",
    destination: "A03",
    approachStationId: null,
    origin: ["A01", arrivalSeconds - 100],
    stops: [
      ["A02", arrivalSeconds],
      ["A03", arrivalSeconds + 100],
    ],
  };
}

function readDistance(
  simulator: ReturnType<typeof createTrainSimulator>,
  trains: readonly LiveTrain[],
  now: number,
  trainId: string,
): number {
  return simulator.step(trains, now).get(trainId)?.distance ?? Number.NaN;
}

describe("train simulation", function () {
  it("speeds up out of a station and brakes into the next one", function () {
    const simulator = createTrainSimulator(geometry);
    const train = createTrain("a", 1_100);
    const start = readDistance(simulator, [train], 1_000, "a");
    const departed = readDistance(simulator, [train], 1_010, "a");
    const middle = readDistance(simulator, [train], 1_050, "a");
    const cruising = readDistance(simulator, [train], 1_060, "a");
    const braking = readDistance(simulator, [train], 1_090, "a");
    const stopped = readDistance(simulator, [train], 1_100, "a");
    expect(cruising - middle).toBeGreaterThan(departed - start);
    expect(cruising - middle).toBeGreaterThan(stopped - braking);
  });

  it("never moves a train backward or jumps it when a new prediction arrives", function () {
    const simulator = createTrainSimulator(geometry);
    const before = readDistance(simulator, [createTrain("a", 1_100)], 1_050, "a");
    const delayed = readDistance(simulator, [createTrain("a", 1_115)], 1_050.1, "a");
    const early = readDistance(simulator, [createTrain("a", 1_080)], 1_050.2, "a");
    expect(delayed).toBeGreaterThanOrEqual(before - 0.01);
    expect(early).toBeGreaterThan(delayed);
    expect(early - before).toBeLessThan(10);
  });

  it("keeps a following train behind the one ahead", function () {
    const simulator = createTrainSimulator(geometry);
    const trains = [createTrain("lead", 1_100), createTrain("next", 1_102)];
    const lead = readDistance(simulator, trains, 1_060, "lead");
    const next = readDistance(simulator, trains, 1_060, "next");
    expect(lead - next).toBeCloseTo(190, 0);
  });

  it("does not leap when a refresh changes a prediction on the same track", function () {
    const simulator = createTrainSimulator(geometry);
    readDistance(simulator, [createTrain("a", 1_100)], 1_050, "a");
    const before = readDistance(simulator, [createTrain("a", 1_100)], 1_050.1, "a");
    const after = readDistance(simulator, [createTrain("a", 1_080)], 1_050.2, "a");
    expect(after).toBeGreaterThanOrEqual(before);
    expect(after - before).toBeLessThan(6);
  });
});
