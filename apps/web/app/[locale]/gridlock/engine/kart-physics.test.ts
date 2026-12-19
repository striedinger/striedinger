import { describe, expect, it } from "vitest";

import { racerAt } from "./characters";
import { KartBrain } from "./kart-ai";
import { baseTopSpeed, KartBody } from "./kart-physics";
import { gridSlot } from "./round-schedule";
import { lapLength, probeRoads } from "./track";

const step = 1 / 120;

function createKart(slot: number): KartBody {
  const start = gridSlot(slot);
  return new KartBody(racerAt(0), start.x, start.z, start.heading);
}

function driveLaps(laps: number): { readonly lap: number; readonly seconds: number } {
  const kart = createKart(3);
  const brain = new KartBrain(42);
  let seconds = 0;
  while (kart.progress.lap < laps && seconds < 200) {
    kart.step(brain.think(kart, [], step, true), step);
    seconds += step;
  }
  return { lap: kart.progress.lap, seconds };
}

describe("kart physics", function () {
  it("accelerates toward top speed on the opening straight", function () {
    const kart = createKart(0);
    for (let tick = 0; tick < 120 * 4; tick += 1) {
      kart.step({ steer: 0, throttle: 1, brake: false, drift: false }, step);
    }

    expect(kart.forwardSpeed).toBeGreaterThan(baseTopSpeed * 0.75);
    expect(kart.forwardSpeed).toBeLessThanOrEqual(kart.topSpeed + 0.5);
  });

  it("rewards a long drift with a mini-turbo", function () {
    const kart = createKart(0);
    for (let tick = 0; tick < 120 * 2; tick += 1) {
      kart.step({ steer: 0, throttle: 1, brake: false, drift: false }, step);
    }
    for (let tick = 0; tick < 105; tick += 1) {
      kart.step({ steer: 0.5, throttle: 1, brake: false, drift: true }, step);
    }
    const { turboTier } = kart.step({ steer: 0, throttle: 1, brake: false, drift: false }, step);

    expect(turboTier).toBeGreaterThan(0);
    expect(kart.boostTime).toBeGreaterThan(0);
  });

  it("keeps a kart that steers into a building on the road", function () {
    const kart = createKart(0);
    for (let tick = 0; tick < 120 * 6; tick += 1) {
      kart.step({ steer: 1, throttle: 1, brake: false, drift: false }, step);
      expect(probeRoads(kart.x, kart.z).clearance).toBeLessThan(0.5);
    }
  });

  it("lets a computer driver complete two laps of the course", function () {
    const { lap, seconds } = driveLaps(2);

    expect(lap).toBe(2);
    expect(seconds).toBeLessThan((lapLength / baseTopSpeed) * 2 * 1.8);
  });
});
