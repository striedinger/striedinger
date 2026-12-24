import { describe, expect, it } from "vitest";

import type { LiveBus } from "./types";

import { matchBusToStreet } from "../../../../lib/mta/bus-path";
import { encodePolyline } from "../../../../lib/mta/polyline";
import { createBusSimulator, type SimulatedBus } from "./bus-simulator";

const avenue = encodePolyline([
  [-73.98, 40.73],
  [-73.98, 40.74],
  [-73.97, 40.74],
]);

const uptown = { direction: 0, headsign: "Uptown", polyline: avenue };

function createBus(latitude: number): LiveBus {
  const match = matchBusToStreet([uptown], {
    longitude: -73.98005,
    latitude,
    bearing: 90,
    direction: 0,
  });
  if (!match) throw new Error("Expected the bus to be on its route");
  return {
    id: "1",
    route: "M1",
    color: "#0039a6",
    headsign: match.headsign,
    nextStop: "",
    updatedAt: 0,
    path: match.path,
  };
}

function measureRemaining(buses: ReadonlyMap<string, SimulatedBus>): number {
  const bus = buses.get("1");
  if (!bus) throw new Error("Expected the bus to be on the map");
  return bus.path.length - bus.distance;
}

describe("live bus movement", () => {
  it("drives toward a new position without jumping or overshooting", () => {
    const simulator = createBusSimulator();
    simulator.step([createBus(40.733)], 0);
    const next = createBus(40.735);
    const remaining = Array.from({ length: 900 }, function step(_value, index) {
      return measureRemaining(simulator.step([next], (index + 1) / 10));
    });
    expect(remaining[0]).toBeGreaterThan(200);
    expect(remaining.at(-1)).toBeLessThan(2);
    expect(Math.min(...remaining)).toBeGreaterThanOrEqual(0);
  });

  it("matches the street heading the same way as the bus", () => {
    const southbound = encodePolyline([
      [-73.9802, 40.74],
      [-73.9802, 40.73],
    ]);
    const match = matchBusToStreet(
      [uptown, { direction: 0, headsign: "Downtown", polyline: southbound }],
      { longitude: -73.9801, latitude: 40.735, bearing: 270, direction: 0 },
    );
    expect(match?.headsign).toBe("Downtown");
  });

  it("ignores positions far from the route", () => {
    expect(
      matchBusToStreet([uptown], {
        longitude: -73.99,
        latitude: 40.735,
        bearing: 90,
        direction: 0,
      }),
    ).toBeNull();
  });
});
