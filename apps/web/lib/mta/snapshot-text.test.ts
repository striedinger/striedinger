import { describe, expect, it } from "vitest";

import type { LiveTrain, LiveTrainSnapshot } from "../../app/[locale]/mta/map/types";

import { decodeSnapshot, encodeSnapshot } from "./snapshot-text";

const running: LiveTrain = {
  id: "gtfs:130250_1..N15R",
  route: "1",
  direction: "N",
  destination: "101",
  origin: ["104", 1_798_172_250],
  approachStationId: "106",
  stops: [
    ["103", 1_798_172_340],
    ["101", 1_798_172_335],
  ],
};
const waiting: LiveTrain = {
  id: "gtfs-l:132450_L..S",
  route: "L",
  direction: "S",
  destination: "L29",
  origin: null,
  approachStationId: null,
  stops: [["L01", 1_798_172_100]],
};
const snapshot: LiveTrainSnapshot = {
  trains: [running],
  waitingTrains: [waiting],
  updatedAt: 1_798_172_300,
  isComplete: false,
};

describe("compact train snapshots", () => {
  it.each([
    ["every field", snapshot],
    ["no running trains", { ...snapshot, trains: [] }],
    ["no trains at all", { ...snapshot, trains: [], waitingTrains: [], isComplete: true }],
  ])("restores %s exactly", (_, original) => {
    expect(decodeSnapshot(encodeSnapshot(original))).toEqual(original);
  });

  it("rejects text that is not a snapshot", () => {
    expect(decodeSnapshot("<!doctype html><title>Error</title>")).toBeNull();
    expect(decodeSnapshot("")).toBeNull();
  });
});
