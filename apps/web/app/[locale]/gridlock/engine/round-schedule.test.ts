import { describe, expect, it } from "vitest";

import { gridSlot, worldRoundAt } from "./round-schedule";
import { advanceProgress, createProgress, routePointAt } from "./track";

describe("shared world rounds", function () {
  it("moves every client through the same grid, race, and results phases", function () {
    const roundStart = 140_000 * 1000;

    expect(worldRoundAt(roundStart + 1_000)).toMatchObject({ phase: "grid", countdown: null });
    expect(worldRoundAt(roundStart + 4_200)).toMatchObject({ phase: "grid", countdown: 2 });
    expect(worldRoundAt(roundStart + 30_000)).toMatchObject({ phase: "racing", raceSeconds: 24 });
    expect(worldRoundAt(roundStart + 130_000)).toMatchObject({ phase: "results" });
    expect(worldRoundAt(roundStart + 130_000).secondsUntilNextRace).toBeCloseTo(16);
  });

  it("starts karts behind the line and counts a lap when they cross it", function () {
    const slot = gridSlot(5);
    let progress = createProgress(slot.x, slot.z);

    expect(progress.lap).toBe(-1);

    for (let distance = -20; distance < 30; distance += 5) {
      const point = routePointAt(distance);
      progress = advanceProgress(progress, point.x, point.z);
    }

    expect(progress.lap).toBe(0);
  });
});
