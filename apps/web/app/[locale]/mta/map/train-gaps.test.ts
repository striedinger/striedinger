import { describe, expect, it } from "vitest";

import type { LiveTrain, LiveTrainSnapshot } from "./types";

import { createTrainGapFiller } from "./train-gaps";

const train: LiveTrain = {
  id: "gtfs:trip",
  route: "4",
  direction: "S",
  destination: "250",
  origin: null,
  approachStationId: null,
  stops: [
    ["635", 1_000],
    ["250", 2_000],
  ],
};

function createSnapshot(
  updatedAt: number,
  trains: readonly LiveTrain[],
  waitingTrains: readonly LiveTrain[] = [],
): LiveTrainSnapshot {
  return { trains, waitingTrains, updatedAt, isComplete: true };
}

describe("gaps in the train feed", () => {
  it("keeps a train through a short gap, then lets it go", () => {
    const filler = createTrainGapFiller();
    filler.fill(createSnapshot(1_000, [train]));
    expect(filler.fill(createSnapshot(1_020, [])).trains).toEqual([train]);
    expect(filler.fill(createSnapshot(1_060, [])).trains).toEqual([train]);
    expect(filler.fill(createSnapshot(1_080, [])).trains).toEqual([]);
  });

  it("lets a train go when it finishes or goes back to waiting", () => {
    const finished = createTrainGapFiller();
    finished.fill(createSnapshot(1_950, [train]));
    expect(finished.fill(createSnapshot(1_970, [])).trains).toEqual([]);
    const waiting = createTrainGapFiller();
    waiting.fill(createSnapshot(1_000, [train]));
    expect(waiting.fill(createSnapshot(1_020, [], [train])).trains).toEqual([]);
  });
});
