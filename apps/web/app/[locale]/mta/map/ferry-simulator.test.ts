import { describe, expect, it } from "vitest";

import type { SimulatedFerry } from "./ferry-simulator";
import type { LiveFerry } from "./types";

import { getScheduledFerries } from "../../../../lib/mta/ferry-timetable";
import { encodePolyline } from "../../../../lib/mta/polyline";
import { createFerrySimulator } from "./ferry-simulator";
import { toLocalPoint } from "./local-space";

const ferry: LiveFerry = {
  id: "nyc-1",
  kind: "nyc",
  route: "ER",
  name: "East River",
  color: "#00839c",
  destination: "Wall St./Pier 11",
  longitude: -73.97,
  latitude: 40.72,
  heading: 350,
  speed: 10,
  updatedAt: 0,
  stops: [],
};

const harbor = {
  id: "crossing",
  service: "weekday",
  from: "St. George",
  to: "Whitehall",
  departure: 23 * 3_600 + 45 * 60,
  arrival: 24 * 3_600 + 10 * 60,
  path: encodePolyline([
    [-74.072, 40.644],
    [-74.013, 40.701],
  ]),
};

const weekday = {
  id: "weekday",
  weekdays: [false, true, true, true, true, true, false],
  start: "20260101",
  end: "20271231",
  addedDates: [],
  removedDates: ["20261225"],
};

function findCrossings(time: string) {
  return getScheduledFerries([harbor], [weekday], Date.parse(time) / 1_000);
}

interface FerryStep {
  readonly heading: number;
  readonly gap: number;
}

function readFerry(ferries: ReadonlyMap<string, SimulatedFerry>): SimulatedFerry {
  const state = ferries.get(ferry.id);
  if (!state) throw new Error("Expected the ferry to be on the map");
  return state;
}

describe("ferry movement", () => {
  it("sails steadily to a new position and turns the short way", () => {
    const simulator = createFerrySimulator();
    simulator.step([ferry], 0);
    const next = { ...ferry, longitude: -73.9685, latitude: 40.721 };
    const target = toLocalPoint([next.longitude, next.latitude]);
    const steps = Array.from({ length: 200 }, function step(_value, index): FerryStep {
      const { heading, position } = readFerry(simulator.step([next], (index + 1) / 10));
      return { heading, gap: Math.hypot(position[0] - target[0], position[1] - target[1]) };
    });
    const gaps = steps.map(function readGap(step: FerryStep) {
      return step.gap;
    });
    const headings = steps.map(function readTurn(step: FerryStep) {
      return ((step.heading + 180) % 360) - 180;
    });
    expect(gaps[0]).toBeGreaterThan(150);
    expect(gaps[50]).toBeGreaterThan(60);
    expect(gaps[50]).toBeLessThan(110);
    expect(gaps.at(-1)).toBeLessThan(1);
    expect(Math.min(...headings)).toBeGreaterThanOrEqual(-10.01);
    expect(Math.max(...headings)).toBeLessThan(90);
  });

  it("places a scheduled crossing that runs past midnight", () => {
    const [crossing] = findCrossings("2026-12-23T05:05:00Z");
    expect(crossing?.sailing.to).toBe("Whitehall");
    expect(crossing?.arrivesIn).toBe(300);
    expect(crossing?.latitude).toBeGreaterThan(40.68);
    expect(crossing?.latitude).toBeLessThan(40.701);
    expect(crossing?.heading).toBeCloseTo(38, -1);
  });

  it("follows weekday service and holiday exceptions", () => {
    expect(findCrossings("2026-12-25T04:55:00Z")).toHaveLength(1);
    expect(findCrossings("2026-12-26T04:55:00Z")).toHaveLength(0);
    expect(findCrossings("2026-12-27T04:55:00Z")).toHaveLength(0);
  });

  it("boards the midnight boat before the day changes, on the next day's service", () => {
    const midnightBoat = { ...harbor, departure: 0, arrival: 25 * 60 };
    function findBoarding(time: string) {
      return getScheduledFerries([midnightBoat], [weekday], Date.parse(time) / 1_000);
    }
    const [boarding] = findBoarding("2026-12-22T23:57:00-05:00");
    expect(boarding).toMatchObject({ speed: 0, arrivesIn: 28 * 60 });
    expect(findBoarding("2026-12-22T23:55:00-05:00")).toHaveLength(0);
    expect(findBoarding("2026-12-24T23:57:00-05:00")).toHaveLength(0);
  });
});
