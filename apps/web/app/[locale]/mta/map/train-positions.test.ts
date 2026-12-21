import { describe, expect, it } from "vitest";

import type { LiveTrain } from "./types";

import { createTrackGeometry, getStationDepartures, locateTrain } from "./train-positions";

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
  stops: [
    ["A02", 1_100],
    ["A03", 1_200],
  ],
};

describe("live train positions", function () {
  it("moves a train along the track shape between its estimated departure and next arrival", function () {
    expect(locateTrain(northboundTrain, 1_050, geometry)).toMatchObject({
      coordinate: [-73.99, 40.005],
      isStopped: false,
      nextStationId: "A02",
    });
    expect(locateTrain(northboundTrain, 1_075, geometry)?.bearing).toBeCloseTo(303.1, 0);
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
