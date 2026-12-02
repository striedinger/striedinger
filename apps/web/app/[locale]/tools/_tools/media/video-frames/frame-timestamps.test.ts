import { describe, expect, it } from "vitest";

import {
  evenlySpacedTimestamps,
  formatFrameTime,
  intervalTimestamps,
  maximumExportedFrames,
} from "./frame-timestamps";

describe("intervalTimestamps", function () {
  it("steps from the start and stops before the end", function () {
    expect(intervalTimestamps(10, 3)).toEqual([0, 3, 6, 9]);
    expect(intervalTimestamps(9, 3)).toEqual([0, 3, 6]);
  });

  it("caps the number of frames", function () {
    expect(intervalTimestamps(10_000, 1)).toHaveLength(maximumExportedFrames);
  });
});

describe("evenlySpacedTimestamps", function () {
  it("centers each frame in its share of the video", function () {
    expect(evenlySpacedTimestamps(10, 4)).toEqual([1.25, 3.75, 6.25, 8.75]);
  });

  it("returns nothing for an empty video", function () {
    expect(evenlySpacedTimestamps(0, 4)).toEqual([]);
  });
});

describe("formatFrameTime", function () {
  it("formats minutes and seconds, adding hours when needed", function () {
    expect(formatFrameTime(83)).toBe("01:23");
    expect(formatFrameTime(3723.25, "-", true)).toBe("01-02-03.250");
  });
});
