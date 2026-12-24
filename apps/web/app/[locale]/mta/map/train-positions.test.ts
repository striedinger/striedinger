import { describe, expect, it } from "vitest";

import type { LiveTrain } from "./types";

import {
  createTrackGeometry,
  getStationDepartures,
  locateTrain,
  samplePath,
} from "./train-positions";

const geometry = createTrackGeometry(
  [
    { id: "A01", latitude: 40, longitude: -74 },
    { id: "A02", latitude: 40.01, longitude: -74 },
    { id: "A03", latitude: 40.02, longitude: -74 },
  ],
  [
    {
      key: "A01|A02",
      routes: ["A"],
      path: [
        [-74, 40],
        [-73.99, 40.005],
        [-74, 40.01],
      ],
    },
  ],
);

const northboundTrain: LiveTrain = {
  id: "gtfs-ace:1",
  route: "A",
  direction: "N",
  destination: "A03",
  origin: ["A01", 1_000],
  approachStationId: null,
  stops: [
    ["A02", 1_100],
    ["A03", 1_200],
  ],
};

function readPath(train: LiveTrain) {
  const position = locateTrain(train, 1_075, geometry);
  if (!position) throw new Error("Expected the train to be on the map");
  return position.path;
}

describe("live train positions", function () {
  it("moves a train along the track shape between its estimated departure and next arrival", function () {
    expect(locateTrain(northboundTrain, 1_050, geometry)).toMatchObject({
      coordinate: [-73.99, 40.005],
      isStopped: false,
      nextStationId: "A02",
    });
    expect(locateTrain(northboundTrain, 1_075, geometry)?.bearing).toBeCloseTo(303.1, 0);
  });

  it("keeps the cars behind a train on the bend it has already passed", function () {
    const path = readPath(northboundTrain);
    const lead = samplePath(path, 1_500);
    const rear = samplePath(path, 800);
    expect(lead?.bearing).toBeCloseTo(303.1, 0);
    expect(rear?.bearing).toBeCloseTo(56.9, 0);
  });

  it("holds a train at a station while it dwells and hides it after the trip ends", function () {
    expect(locateTrain(northboundTrain, 1_102, geometry)).toMatchObject({
      coordinate: [-74, 40.01],
      isStopped: true,
    });
    expect(locateTrain(northboundTrain, 1_102, geometry)?.bearing).toBe(0);
    expect(locateTrain(northboundTrain, 1_400, geometry)).toBeNull();
  });

  it("lists upcoming departures at a station without the train's own terminal", function () {
    expect(getStationDepartures([northboundTrain], ["A02"], 1_000)).toStrictEqual([
      {
        trainId: "gtfs-ace:1",
        route: "A",
        direction: "N",
        destination: "A03",
        arrivalSeconds: 1_100,
      },
    ]);
    expect(getStationDepartures([northboundTrain], ["A03"], 1_000)).toStrictEqual([]);
  });
});
