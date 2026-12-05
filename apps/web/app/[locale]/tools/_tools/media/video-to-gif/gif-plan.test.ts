import { describe, expect, it } from "vitest";

import { estimateGifSize, gifHeightFor, maximumGifFrames, planGifFrames } from "./gif-plan";

describe("planGifFrames", function () {
  it("samples the clip at the frame rate", function () {
    const plan = planGifFrames({ end: 3, frameRate: 10, speed: 1, start: 1 });
    expect(plan.timestamps).toHaveLength(20);
    expect(plan.timestamps[0]).toBe(1);
    expect(plan.timestamps[1]).toBeCloseTo(1.1);
    expect(plan.delayMilliseconds).toBe(100);
  });

  it("samples farther apart when sped up", function () {
    const plan = planGifFrames({ end: 4, frameRate: 10, speed: 2, start: 0 });
    expect(plan.timestamps).toHaveLength(20);
    expect(plan.timestamps[1]).toBeCloseTo(0.2);
  });

  it("rounds delays to whole hundredths and caps the frame count", function () {
    expect(planGifFrames({ end: 1, frameRate: 30, speed: 1, start: 0 }).delayMilliseconds).toBe(30);
    expect(planGifFrames({ end: 600, frameRate: 30, speed: 1, start: 0 }).timestamps).toHaveLength(
      maximumGifFrames,
    );
  });
});

describe("gif sizing", function () {
  it("keeps the aspect ratio", function () {
    expect(gifHeightFor(480, 1920, 1080)).toBe(270);
  });

  it("estimates dithered GIFs as larger", function () {
    expect(estimateGifSize(480, 270, 50, true)).toBeGreaterThan(
      estimateGifSize(480, 270, 50, false),
    );
  });
});
